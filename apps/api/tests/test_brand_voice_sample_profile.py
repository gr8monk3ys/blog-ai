"""Adding a sample to a brand profile the user does not have is a 404.

voice_samples has a foreign key to (profile_id, user_id) in brand_profiles.
Adding a sample to an unsaved or someone else's profile (for instance one of
the example profiles /brand/train offers) violated it, and the route turned
that into 500 "Failed to add sample. Please try again later." - advice that
can never work.
"""

import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import asyncpg
from fastapi.testclient import TestClient


def test_sample_for_a_missing_profile_is_a_404():
    from server import app

    storage = MagicMock()
    storage.add_sample = AsyncMock(
        side_effect=asyncpg.ForeignKeyViolationError("violates voice_samples_profile_owner_fk")
    )
    client = TestClient(app)

    with patch("app.routes.brand_voice.get_brand_voice_storage", return_value=storage):
        response = client.post(
            "/api/v1/brand-voice/samples",
            headers={"X-API-Key": "test-key"},
            json={
                "profile_id": str(uuid.uuid4()),
                "content": "We write short, warm sentences for busy bakery owners who want tips today.",
            },
        )

    assert response.status_code == 404
    assert "brand profile" in response.json()["error"].lower()
