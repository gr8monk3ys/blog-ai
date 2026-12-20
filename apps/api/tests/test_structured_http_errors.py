"""An HTTPException whose detail is a dict reaches the client as JSON.

Quota, organization and permission errors raise HTTPException with a dict
detail ({"error": ..., "error_code": "QUOTA_EXCEEDED", "upgrade_url": ...}).
The handler did `str(exc.detail)`, so a free user who used their two daily
generations got `"error": "{'success': False, 'error': 'Daily quota of 2
generations exceeded...', 'tier': <SubscriptionTier.FREE: 'free'>, ...}"`
and the machine-readable code became RATE_LIMIT_EXCEEDED.
"""

from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.error_handlers import register_exception_handlers
from src.types.usage import SubscriptionTier


def _client() -> TestClient:
    app = FastAPI()
    register_exception_handlers(app)

    @app.post("/generate")
    def generate():
        raise HTTPException(
            status_code=429,
            detail={
                "success": False,
                "error": "Daily quota of 2 generations exceeded. Try again tomorrow.",
                "error_code": "QUOTA_EXCEEDED",
                "tier": SubscriptionTier.FREE,
                "quota_limit": 2,
                "reset_date": datetime(2026, 12, 21, tzinfo=timezone.utc),
                "upgrade_url": "/pricing",
            },
        )

    return TestClient(app)


def test_dict_detail_keeps_its_message_and_code():
    body = _client().post("/generate").json()

    assert body["error"] == "Daily quota of 2 generations exceeded. Try again tomorrow."
    assert body["error_code"] == "QUOTA_EXCEEDED"
    assert body["detail"]["upgrade_url"] == "/pricing"
    assert body["detail"]["tier"] == "free"
    assert body["detail"]["reset_date"].startswith("2026-12-21")


def test_dict_detail_message_is_scrubbed_like_a_string_detail():
    app = FastAPI()
    register_exception_handlers(app)

    @app.post("/checkout")
    def checkout():
        raise HTTPException(
            status_code=500,
            detail={"error": "Failed to create checkout session", "success": False},
        )

    body = TestClient(app).post("/checkout").json()

    assert body["error"] == "An error occurred while processing your request"
    assert body["detail"]["error"] == body["error"]
