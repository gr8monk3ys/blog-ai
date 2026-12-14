"""Tests for the signed-out voice check (POST /api/v1/public/voice-check)."""

import os
import sys
from datetime import date, timedelta
from unittest.mock import patch

import pytest

os.environ["DEV_API_KEY"] = "test-key"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["ENVIRONMENT"] = "development"
os.environ["OPENAI_API_KEY"] = "sk-test-mock-key-for-unit-tests-only"

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient  # noqa: E402
from hypothesis import given, strategies as st  # noqa: E402

from app.routes import voice_check  # noqa: E402
from app.routes.voice_check import DailyAllowance  # noqa: E402
from src.text_generation.core import TextGenerationError  # noqa: E402
from src.types.brand import VoiceScore  # noqa: E402

URL = "/api/v1/public/voice-check"
BODY = {"sample": "s" * 250, "draft": "d" * 250}
SCORE = VoiceScore(
    overall_score=0.823,
    tone_match=0.9,
    vocabulary_match=0.71,
    style_match=0.8,
    deviations=["Sentences are longer than typical brand content"],
    suggestions=["Break up long sentences for better readability"],
)


@pytest.fixture
def client():
    voice_check._allowance = DailyAllowance(voice_check.DAILY_CHECKS_PER_IP)
    from server import app

    return TestClient(app)


def test_scores_without_an_api_key(client):
    with patch.object(voice_check, "_check", return_value=SCORE):
        response = client.post(URL, json=BODY)
    assert response.status_code == 200
    assert response.json() == {
        "overall": 82,
        "tone": 90,
        "vocabulary": 71,
        "style": 80,
        "deviations": SCORE.deviations,
        "suggestions": SCORE.suggestions,
        "checks_left_today": voice_check.DAILY_CHECKS_PER_IP - 1,
    }


def test_rejects_short_inputs_before_spending_an_llm_call(client):
    with patch.object(voice_check, "_check") as check:
        response = client.post(URL, json={"sample": "too short", "draft": "d" * 250})
    assert response.status_code == 422
    check.assert_not_called()


def test_stops_after_the_daily_allowance(client):
    with patch.object(voice_check, "_check", return_value=SCORE):
        for _ in range(voice_check.DAILY_CHECKS_PER_IP):
            assert client.post(URL, json=BODY).status_code == 200
        response = client.post(URL, json=BODY)
    assert response.status_code == 429
    assert "Sign up" in response.json()["detail"]


def test_a_model_failure_does_not_spend_a_check(client):
    with patch.object(voice_check, "_check", side_effect=TextGenerationError("down")):
        assert client.post(URL, json=BODY).status_code == 503
    with patch.object(voice_check, "_check", return_value=SCORE):
        response = client.post(URL, json=BODY)
    assert response.json()["checks_left_today"] == voice_check.DAILY_CHECKS_PER_IP - 1


def test_unavailable_without_any_llm_key(client, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    assert client.post(URL, json=BODY).status_code == 503


@given(
    limit=st.integers(min_value=1, max_value=8),
    ops=st.lists(
        st.tuples(st.sampled_from(["take", "refund"]), st.sampled_from(["a", "b"]), st.integers(0, 2)),
        max_size=60,
    ),
)
def test_allowance_never_grants_more_than_the_limit_per_key_per_day(limit, ops):
    allowance = DailyAllowance(limit)
    start = date(2026, 11, 20)
    granted = {}
    for op, key, day_offset in sorted(ops, key=lambda o: o[2]):
        day = start + timedelta(days=day_offset)
        if op == "refund":
            allowance.refund(key, day)
            if granted.get((key, day), 0) > 0:
                granted[(key, day)] -= 1
            continue
        left = allowance.take(key, day)
        if left >= 0:
            granted[(key, day)] = granted.get((key, day), 0) + 1
            assert left == limit - granted[(key, day)]
        assert granted.get((key, day), 0) <= limit


def test_a_forged_forwarded_for_prefix_does_not_reset_the_allowance(client):
    with patch.object(voice_check, "_check", return_value=SCORE):
        for n in range(voice_check.DAILY_CHECKS_PER_IP):
            forged = {"X-Forwarded-For": f"10.0.0.{n}, 203.0.113.7"}
            assert client.post(URL, json=BODY, headers=forged).status_code == 200
        response = client.post(URL, json=BODY, headers={"X-Forwarded-For": "10.9.9.9, 203.0.113.7"})
    assert response.status_code == 429
