"""
Account deletion against a real Postgres.

A user who deletes their account loses everything they made (content, brand
profiles, chats, knowledge files, keys, usage) and their open subscription is
cancelled in Stripe first. Billing records stay, and nothing of anyone else's is
touched. Stripe is a fake here: no request leaves the test. These run only where
a migrated Postgres is reachable (the `Backend DB Tests` job; locally:
DATABASE_URL=... scripts/verify-api.sh db).
"""

import asyncio
import os
import sys
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from .stripe_mock import install_mock_stripe

install_mock_stripe()


def _reachable_db_url():
    url = os.environ.get("TEST_DATABASE_URL") or os.environ.get("DATABASE_URL")
    if not url:
        return None
    try:
        import asyncpg

        async def _check():
            conn = await asyncpg.connect(dsn=url, statement_cache_size=0)
            try:
                return await conn.fetchval("SELECT to_regclass('public.generated_content')")
            finally:
                await conn.close()

        return url if asyncio.run(_check()) else None
    except Exception:
        return None


_DB_URL = _reachable_db_url()


class FakeStripe:
    """Records cancels; lists the subscriptions it was given per customer."""

    def __init__(self, subscriptions=None, fail=False):
        self.subscriptions = subscriptions or {}
        self.cancelled = []
        self.fail = fail

    def list(self, customer, status="all", limit=100):
        if self.fail:
            raise RuntimeError("stripe is down")
        return SimpleNamespace(data=self.subscriptions.get(customer, []))

    def cancel(self, subscription_id):
        if self.fail:
            raise RuntimeError("stripe is down")
        self.cancelled.append(subscription_id)
        return SimpleNamespace(id=subscription_id, status="canceled")


@unittest.skipUnless(_DB_URL, "needs a migrated Postgres (DATABASE_URL)")
class TestAccountDeletionDb(unittest.TestCase):
    def setUp(self):
        import asyncpg

        self.asyncpg = asyncpg
        suffix = uuid.uuid4().hex[:8]
        self.alice = f"user_alice_{suffix}"
        self.bob = f"user_bob_{suffix}"
        self.solo_org = f"org_solo_{suffix}"
        self.shared_org = f"org_shared_{suffix}"
        self.sub_id = f"sub_{suffix}"
        self.customer_id = f"cus_{suffix}"
        os.environ["DATABASE_URL"] = _DB_URL
        import src.db as db

        db._pool = None
        self.db = db
        self._run(self._seed())

    def tearDown(self):
        self._run(self._cleanup())

    def _run(self, coro):
        return asyncio.run(coro)

    async def _conn(self):
        return await self.asyncpg.connect(dsn=_DB_URL, statement_cache_size=0)

    async def _seed(self):
        conn = await self._conn()
        try:
            for user in (self.alice, self.bob):
                await conn.execute(
                    "INSERT INTO generated_content (user_id, tool_id, output, provider) "
                    "VALUES ($1, 'blog', 'a post', 'openai')",
                    user,
                )
                await conn.execute(
                    "INSERT INTO brand_profiles (user_id, name, slug) VALUES ($1, 'Voice', $2)",
                    user,
                    f"voice-{user}",
                )
                await conn.execute(
                    "INSERT INTO conversations (id, owner_id) VALUES ($1, $2)",
                    f"conv-{user}",
                    user,
                )
                await conn.execute(
                    "INSERT INTO kb_documents (id, user_id) VALUES ($1, $2)",
                    f"doc-{user}",
                    user,
                )
                await conn.execute(
                    "INSERT INTO payments (user_id) VALUES ($1)",
                    user,
                )
            await conn.execute(
                "INSERT INTO organizations (id, name, slug, created_by) VALUES "
                "($1, 'Solo', $1, $3), ($2, 'Shared', $2, $3)",
                self.solo_org,
                self.shared_org,
                self.alice,
            )
            await conn.execute(
                "INSERT INTO organization_members (org_id, user_id, role) VALUES "
                "($1, $3, 'owner'), ($2, $3, 'owner'), ($2, $4, 'member')",
                self.solo_org,
                self.shared_org,
                self.alice,
                self.bob,
            )
            await conn.execute(
                "INSERT INTO stripe_customers (user_id, customer_id) VALUES ($1, $2)",
                self.alice,
                self.customer_id,
            )
            await conn.execute(
                "INSERT INTO stripe_subscriptions (subscription_id, user_id, customer_id, tier, status) "
                "VALUES ($1, $2, $3, 'pro', 'active')",
                self.sub_id,
                self.alice,
                self.customer_id,
            )
        finally:
            await conn.close()

    async def _cleanup(self):
        conn = await self._conn()
        try:
            for table, column in (
                ("generated_content", "user_id"),
                ("brand_profiles", "user_id"),
                ("conversations", "owner_id"),
                ("kb_documents", "user_id"),
                ("payments", "user_id"),
                ("organization_members", "user_id"),
                ("stripe_customers", "user_id"),
                ("stripe_subscriptions", "user_id"),
            ):
                await conn.execute(
                    f"DELETE FROM {table} WHERE {column} = ANY($1::text[])",
                    [self.alice, self.bob],
                )
            await conn.execute(
                "DELETE FROM organizations WHERE id = ANY($1::text[])",
                [self.solo_org, self.shared_org],
            )
        finally:
            await conn.close()

    async def _count(self, table, column, user):
        conn = await self._conn()
        try:
            return await conn.fetchval(f"SELECT count(*) FROM {table} WHERE {column} = $1", user)
        finally:
            await conn.close()

    async def _fetchval(self, query, *args):
        conn = await self._conn()
        try:
            return await conn.fetchval(query, *args)
        finally:
            await conn.close()

    def _delete(self, fake, configured=True):
        from src.account import deletion

        async def run():
            # The pool belongs to this event loop, so it is closed in it too.
            try:
                return await deletion.delete_account(self.alice)
            finally:
                await self.db.close_pool()

        with patch.object(deletion, "_stripe_configured", return_value=configured), patch.object(
            deletion.stripe, "Subscription", fake
        ):
            return self._run(run())

    def test_removes_the_users_data_and_keeps_everyone_elses(self):
        fake = FakeStripe({self.customer_id: [SimpleNamespace(id=self.sub_id, status="active")]})
        result = self._delete(fake)

        for table, column in (
            ("generated_content", "user_id"),
            ("brand_profiles", "user_id"),
            ("conversations", "owner_id"),
            ("kb_documents", "user_id"),
            ("organization_members", "user_id"),
        ):
            self.assertEqual(self._run(self._count(table, column, self.alice)), 0, table)
            self.assertEqual(self._run(self._count(table, column, self.bob)), 1, table)
        self.assertGreaterEqual(result.rows_deleted, 5)

    def test_cancels_the_open_subscription_before_deleting(self):
        fake = FakeStripe({self.customer_id: [SimpleNamespace(id=self.sub_id, status="active")]})
        result = self._delete(fake)

        self.assertEqual(fake.cancelled, [self.sub_id])
        self.assertEqual(result.subscriptions_cancelled, [self.sub_id])
        status = self._run(
            self._fetchval(
                "SELECT status FROM stripe_subscriptions WHERE subscription_id = $1", self.sub_id
            )
        )
        self.assertEqual(status, "canceled")

    def test_keeps_billing_records(self):
        self._delete(FakeStripe({self.customer_id: []}))
        self.assertEqual(self._run(self._count("payments", "user_id", self.alice)), 1)
        self.assertEqual(self._run(self._count("stripe_customers", "user_id", self.alice)), 1)

    def test_deletes_an_organization_only_when_no_one_else_is_in_it(self):
        self._delete(FakeStripe({self.customer_id: []}))
        remaining = self._run(
            self._fetchval(
                "SELECT array_agg(id ORDER BY id) FROM organizations WHERE id = ANY($1::text[])",
                [self.solo_org, self.shared_org],
            )
        )
        self.assertEqual(remaining, [self.shared_org])

    def test_stripe_failure_deletes_nothing(self):
        from src.account import deletion

        fake = FakeStripe({self.customer_id: []}, fail=True)
        with self.assertRaises(deletion.AccountDeletionError):
            self._delete(fake)
        self.assertEqual(self._run(self._count("generated_content", "user_id", self.alice)), 1)

    def test_open_subscription_without_stripe_deletes_nothing(self):
        from src.account import deletion

        with self.assertRaises(deletion.AccountDeletionError):
            self._delete(FakeStripe(), configured=False)
        self.assertEqual(self._run(self._count("generated_content", "user_id", self.alice)), 1)

    def test_runs_again_safely(self):
        fake = FakeStripe({self.customer_id: [SimpleNamespace(id=self.sub_id, status="active")]})
        self._delete(fake)
        again = self._delete(FakeStripe({self.customer_id: []}))
        self.assertEqual(again.rows_deleted, 0)
        self.assertEqual(again.subscriptions_cancelled, [])


if __name__ == "__main__":
    unittest.main()
