"""
Tests for DELETE /account: only a signed-in session can delete an account.
The deletion itself is faked here; test_account_deletion_db covers it on Postgres.
"""

import os
import sys
import unittest
from unittest.mock import AsyncMock, patch

os.environ["DEV_API_KEY"] = "test-key"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["ENVIRONMENT"] = "development"
os.environ["OPENAI_API_KEY"] = "sk-test-mock-key-for-unit-tests-only"

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient

from src.account import deletion

SESSION = {"Authorization": "Bearer session-token"}


class TestDeleteAccount(unittest.TestCase):
    def setUp(self):
        from server import app

        self.client = TestClient(app)
        self.patches = [
            patch("app.auth.clerk_jwt.is_clerk_jwt_configured", return_value=True),
            patch(
                "app.auth.clerk_jwt.verify_clerk_session_token",
                return_value={"sub": "user_session_123"},
            ),
        ]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()

    def test_a_signed_in_user_deletes_their_own_account(self):
        result = deletion.AccountDeletionResult(rows_deleted=9, subscriptions_cancelled=["sub_1"])
        with patch.object(deletion, "delete_account", AsyncMock(return_value=result)) as fake:
            response = self.client.delete("/api/v1/account", headers=SESSION)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"deleted": True, "rows_deleted": 9, "subscriptions_cancelled": 1},
        )
        fake.assert_awaited_once_with("user_session_123")

    def test_an_api_key_cannot_delete_an_account(self):
        with patch.object(deletion, "delete_account", AsyncMock()) as fake:
            response = self.client.delete("/api/v1/account", headers={"X-API-Key": "test-key"})

        self.assertEqual(response.status_code, 403)
        fake.assert_not_awaited()

    def test_no_credentials_is_unauthorized(self):
        response = self.client.delete("/api/v1/account")
        self.assertEqual(response.status_code, 401)

    def test_a_failed_deletion_says_nothing_was_removed(self):
        with patch.object(
            deletion,
            "delete_account",
            AsyncMock(side_effect=deletion.AccountDeletionError("the subscription could not be cancelled")),
        ):
            response = self.client.delete("/api/v1/account", headers=SESSION)

        self.assertEqual(response.status_code, 503)
        self.assertIn("Nothing was removed", response.text)


if __name__ == "__main__":
    unittest.main()
