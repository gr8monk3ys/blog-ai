"""
Books and exports are Starter-and-up, as /pricing says.

The plan list in src/types/usage.py (TIER_CONFIGS) is the one source: the API
refuses a Free user with 403 TIER_REQUIRED naming the plan that includes the
feature, and lets Starter, Pro and Business through.
"""

import os
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

os.environ["DEV_API_KEY"] = "test-key"

HEADERS = {"X-API-Key": "test-key"}
PAID_TIERS = ["starter", "pro", "business"]
EXPORT_BODY = {"title": "Plan test", "content": "# Hi\n\nBody.", "content_type": "blog"}
EXPORT_PATHS = [
    "/export/markdown",
    "/export/html",
    "/export/text",
    "/export/pdf",
    "/export/wordpress",
    "/export/medium",
    "/api/v1/export/markdown",
]
BATCH_FORMATS = ["json", "csv", "markdown", "zip"]
BOOK_PATHS = ["/generate-book", "/api/v1/generate-book"]
BOOK_BODY = {"title": "A plan test", "num_chapters": 1, "conversation_id": "conv-plan-test"}


@pytest.fixture
def client():
    from server import app

    return TestClient(app)


def _assert_upgrade_required(response, feature: str) -> None:
    assert response.status_code == 403, response.text
    body = response.json()
    detail = body["detail"]
    assert body["error_code"] == "TIER_REQUIRED"
    assert detail["error_code"] == "TIER_REQUIRED"
    assert detail["feature"] == feature
    assert detail["current_tier"] == "free"
    assert detail["required_tier"] == "starter"
    assert detail["upgrade_url"] == "/pricing"
    assert "Starter" in body["error"]


class TestPlanList:
    def test_books_and_exports_start_at_starter(self):
        from src.types.usage import (
            BOOK_GENERATION,
            EXPORT_FORMATS,
            SubscriptionTier,
            get_tier_config,
            lowest_tier_with,
        )

        for feature in (BOOK_GENERATION, EXPORT_FORMATS):
            assert feature not in get_tier_config(SubscriptionTier.FREE).features
            for tier in PAID_TIERS:
                assert feature in get_tier_config(SubscriptionTier(tier)).features, (tier, feature)
            assert lowest_tier_with(feature).tier == SubscriptionTier.STARTER

    def test_file_limiter_reads_the_same_list(self):
        from src.types.usage import SubscriptionTier, get_tier_config
        from src.usage.limiter import TIER_CONFIGS, UsageTier

        for tier in UsageTier:
            assert TIER_CONFIGS[tier].features_enabled == get_tier_config(
                SubscriptionTier(tier.value)
            ).features


class TestExportGate:
    @pytest.mark.parametrize("path", EXPORT_PATHS)
    def test_free_user_is_told_to_upgrade(self, client, plan_tier, path):
        plan_tier("free")
        _assert_upgrade_required(client.post(path, json=EXPORT_BODY, headers=HEADERS), "export_formats")

    @pytest.mark.parametrize("tier", PAID_TIERS)
    @pytest.mark.parametrize("path", EXPORT_PATHS)
    def test_paid_user_can_export(self, client, plan_tier, tier, path):
        plan_tier(tier)
        assert client.post(path, json=EXPORT_BODY, headers=HEADERS).status_code == 200

    def test_unauthenticated_export_is_still_401(self, client, plan_tier):
        plan_tier("starter")
        assert client.post("/export/markdown", json=EXPORT_BODY).status_code == 401


class TestBatchExportGate:
    @pytest.mark.parametrize("fmt", BATCH_FORMATS)
    def test_free_user_is_told_to_upgrade(self, client, plan_tier, fmt):
        plan_tier("free")
        response = client.get(f"/batch/export/job-1?format={fmt}", headers=HEADERS)
        _assert_upgrade_required(response, "export_formats")

    @pytest.mark.parametrize("tier", PAID_TIERS)
    def test_paid_user_reaches_the_job_lookup(self, client, plan_tier, tier):
        plan_tier(tier)
        store = AsyncMock()
        store.get_job_if_owned.return_value = None
        with patch("app.routes.batch_export._job_store", store):
            response = client.get("/api/v1/batch/export/missing?format=json", headers=HEADERS)
        assert response.status_code == 404


class TestBookGate:
    @pytest.mark.parametrize("path", BOOK_PATHS)
    def test_free_user_is_told_to_upgrade_before_any_generation(self, client, plan_tier, path):
        plan_tier("free")
        with patch("app.routes.book.generate_book") as generate, patch(
            "app.routes.book.require_quota", new_callable=AsyncMock
        ) as quota, patch(
            "app.routes.book.check_generation_rate_limit", new_callable=AsyncMock
        ) as rate_limit, patch(
            # If the gate ever lets Free through, record nothing in the local usage file.
            "app.routes.book.increment_usage_for_operation", new_callable=AsyncMock
        ):
            response = client.post(path, json=BOOK_BODY, headers=HEADERS)
        _assert_upgrade_required(response, "book_generation")
        generate.assert_not_called()
        quota.assert_not_called()
        rate_limit.assert_not_called()

    @pytest.mark.parametrize("tier", PAID_TIERS)
    def test_paid_user_gets_past_the_plan_gate(self, client, plan_tier, tier):
        plan_tier(tier)
        # The next check after the plan is the quota; stopping there proves the
        # plan gate let the request through without running a generation.
        from fastapi import HTTPException

        with patch(
            "app.routes.book.check_generation_rate_limit", new_callable=AsyncMock
        ), patch(
            "app.routes.book.require_quota",
            new_callable=AsyncMock,
            side_effect=HTTPException(status_code=429, detail="quota"),
        ) as quota:
            response = client.post("/generate-book", json=BOOK_BODY, headers=HEADERS)
        assert response.status_code == 429
        quota.assert_awaited_once()


class TestBookResearchMode:
    """/pricing sells Research mode from Starter up; brand voice stays Pro."""

    def _post_until_quota(self, client, body):
        from fastapi import HTTPException

        with patch(
            "app.routes.book.check_generation_rate_limit", new_callable=AsyncMock
        ), patch(
            "app.routes.book.require_quota",
            new_callable=AsyncMock,
            side_effect=HTTPException(status_code=429, detail="quota"),
        ) as quota, patch("app.routes.book.generate_book_with_research") as generate:
            response = client.post("/generate-book", json=body, headers=HEADERS)
        generate.assert_not_called()
        return response, quota

    def test_starter_user_can_ask_for_research(self, client, plan_tier):
        plan_tier("starter")
        response, quota = self._post_until_quota(client, {**BOOK_BODY, "research": True})
        # Reaching the quota check means every plan gate let research through.
        assert response.status_code == 429, response.text
        quota.assert_awaited_once()

    def test_research_mode_is_on_starter_in_the_plan_list(self):
        from src.types.usage import TIER_CONFIGS, SubscriptionTier

        assert "research_mode" not in TIER_CONFIGS[SubscriptionTier.FREE].features
        assert "research_mode" in TIER_CONFIGS[SubscriptionTier.STARTER].features
