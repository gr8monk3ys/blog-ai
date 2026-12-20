"""
Stripe webhook idempotency against a real Postgres.

The sync service claims each Stripe event by inserting its id under the unique
constraint on stripe_webhook_events.event_id, and only the delivery whose insert
wins applies the event. The in-memory fakes in test_subscription_sync_properties
model that; these tests run the real statements, concurrently, on the schema
db/migrations creates. They run only where such a Postgres is reachable (the
`Backend DB Tests` job; locally: DATABASE_URL=... scripts/verify-api.sh db).
"""

import asyncio
import os
import sys
import unittest
import uuid
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from src.types.payments import LiveSubscription, SubscriptionTier, WebhookEventType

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
                return await conn.fetchval(
                    "SELECT to_regclass('public.stripe_webhook_events')"
                )
            finally:
                await conn.close()

        return url if asyncio.run(_check()) else None
    except Exception:
        return None


_DB_URL = _reachable_db_url()


def _slow(query):
    async def slow(*args):
        result = await query(*args)
        await asyncio.sleep(0.01)
        return result

    return slow


class CountingQuota:
    """Stands in for the quota service so each tier grant can be counted."""

    def __init__(self):
        self.grants = []

    async def set_user_tier(self, user_id, tier):
        await asyncio.sleep(0)
        self.grants.append((user_id, tier.value))


@unittest.skipUnless(_DB_URL, "no reachable Postgres with stripe_webhook_events")
class WebhookEventClaimPostgres(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._saved = {k: os.environ.get(k) for k in ("DATABASE_URL", "DATABASE_POOL_MAX_SIZE")}
        os.environ["DATABASE_URL"] = _DB_URL
        # Enough connections for the concurrent deliveries to really overlap.
        os.environ["DATABASE_POOL_MAX_SIZE"] = "10"
        from src.db import close_pool, get_pool

        await close_pool()
        self.pool = await get_pool()
        self.user_id = f"webhook-db-{uuid.uuid4().hex[:12]}"
        self.event_id = f"evt_{uuid.uuid4().hex}"
        await self._cleanup()

        from src.payments import subscription_sync

        self.sync_module = subscription_sync
        self.quota = CountingQuota()
        patchers = [
            patch.object(subscription_sync, "get_quota_service", return_value=self.quota),
            # Every round trip returns after a pause, as over a real network, so
            # concurrent deliveries overlap between any two statements.
            patch.object(subscription_sync, "db_fetchrow", _slow(subscription_sync.db_fetchrow)),
            patch.object(subscription_sync, "db_execute", _slow(subscription_sync.db_execute)),
        ]
        for patcher in patchers:
            patcher.start()
        self.addAsyncCleanup(self._teardown, patchers)

    async def _teardown(self, patchers):
        for patcher in patchers:
            patcher.stop()
        await self._cleanup()
        from src.db import close_pool

        await close_pool()
        for key, value in self._saved.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value

    async def _cleanup(self):
        async with self.pool.acquire() as conn:
            await conn.execute(
                "DELETE FROM stripe_webhook_events WHERE event_id = $1", self.event_id
            )
            await conn.execute("DELETE FROM payments WHERE user_id = $1", self.user_id)
            await conn.execute(
                "DELETE FROM stripe_subscriptions WHERE user_id LIKE $1", self.user_id + "%"
            )
            await conn.execute(
                "DELETE FROM stripe_customers WHERE user_id LIKE $1", self.user_id + "%"
            )
            await conn.execute("DELETE FROM user_quotas WHERE user_id LIKE $1", self.user_id + "%")

    def _service(self):
        service = self.sync_module.SubscriptionSyncService()
        self.assertTrue(service._use_db)
        return service

    async def _payments(self):
        async with self.pool.acquire() as conn:
            return await conn.fetchval(
                "SELECT count(*) FROM payments WHERE user_id = $1", self.user_id
            )

    async def _claims(self):
        async with self.pool.acquire() as conn:
            return await conn.fetchval(
                "SELECT count(*) FROM stripe_webhook_events WHERE event_id = $1",
                self.event_id,
            )

    async def test_concurrent_and_repeated_deliveries_record_one_payment(self):
        event = {
            "event_type": WebhookEventType.INVOICE_PAID.value,
            "event_id": self.event_id,
            "user_id": self.user_id,
            "subscription_id": "sub_db",
            "amount_paid": 1900,
        }
        services = [self._service() for _ in range(8)]  # eight webhook workers

        burst = await asyncio.gather(*(s.sync_webhook_event(dict(event)) for s in services))
        later = [await services[0].sync_webhook_event(dict(event)) for _ in range(3)]

        applied = [r for r in burst + later if r.get("reason") != "duplicate_event"]
        self.assertEqual(len(applied), 1)
        self.assertEqual(await self._payments(), 1)
        self.assertEqual(await self._claims(), 1)
        async with self.pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT user_id, sync_result->>'action' AS action "
                "FROM stripe_webhook_events WHERE event_id = $1",
                self.event_id,
            )
        self.assertEqual(row["user_id"], self.user_id)
        self.assertEqual(row["action"], "payment_recorded")

    async def test_concurrent_checkouts_grant_the_plan_once(self):
        live = LiveSubscription(id="sub_db", status="active", price_id="price_pro")
        event = {
            "event_type": WebhookEventType.CHECKOUT_COMPLETED.value,
            "event_id": self.event_id,
            "user_id": self.user_id,
            "subscription_id": "sub_db",
        }
        services = [self._service() for _ in range(8)]

        async def live_state(subscription_id):
            await asyncio.sleep(0)
            return live

        from src.payments.stripe_service import stripe_service

        with patch.object(stripe_service, "retrieve_subscription", live_state), patch.object(
            stripe_service, "get_tier_for_price_id", return_value=SubscriptionTier.PRO
        ):
            results = await asyncio.gather(
                *(s.sync_webhook_event(dict(event)) for s in services)
            )

        self.assertEqual(
            [r["action"] for r in results if r.get("reason") != "duplicate_event"],
            ["tier_activated_from_checkout"],
        )
        self.assertEqual(self.quota.grants, [(self.user_id, "pro")])

    async def test_failed_processing_releases_the_claim_for_stripes_retry(self):
        event = {
            "event_type": WebhookEventType.SUBSCRIPTION_UPDATED.value,
            "event_id": self.event_id,
            "user_id": self.user_id,
            "subscription_id": "sub_db",
        }
        service = self._service()

        async def stripe_down(subscription_id):
            raise ConnectionError("stripe unreachable")

        from src.payments.stripe_service import stripe_service

        with patch.object(stripe_service, "retrieve_subscription", stripe_down):
            with self.assertRaises(self.sync_module.SubscriptionStateUnavailable):
                await service.sync_webhook_event(dict(event))

        self.assertEqual(await self._claims(), 0)
        self.assertEqual(self.quota.grants, [])

    async def test_recorded_subscription_ids_skip_ended_subscriptions(self):
        async with self.pool.acquire() as conn:
            for subscription_id, status in (
                ("sub_db_active", "active"),
                ("sub_db_past_due", "past_due"),
                ("sub_db_cancelled", "cancelled"),
                ("sub_db_canceled", "canceled"),
                ("sub_db_expired", "incomplete_expired"),
            ):
                await conn.execute(
                    "INSERT INTO stripe_subscriptions (subscription_id, user_id, tier, status) "
                    "VALUES ($1 || $2, $2, 'pro', $3)",
                    subscription_id, self.user_id, status,
                )

        ids = await self.sync_module.recorded_subscription_ids(self.user_id)

        self.assertEqual(
            sorted(ids),
            sorted(f"{s}{self.user_id}" for s in ("sub_db_active", "sub_db_past_due")),
        )

    async def test_reconciliation_repairs_a_paying_user_stuck_on_free(self):
        """
        A tier write that failed on every webhook retry leaves a paying user on
        free, or with no quota row at all. Reconciliation used to look only at
        users already on a paid tier, so it never found them.
        """
        stuck_free = f"{self.user_id}-free"  # quota row says free
        no_quota = f"{self.user_id}-none"  # no quota row at all
        never_paid = f"{self.user_id}-plain"  # free with no subscription: not looked up
        async with self.pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO user_quotas (user_id, tier, period_start, period_end) "
                "VALUES ($1, 'free', NOW(), NOW() + interval '30 days'), "
                "($2, 'free', NOW(), NOW() + interval '30 days')",
                stuck_free, never_paid,
            )
            for user, customer in ((stuck_free, "cus_free"), (no_quota, "cus_none")):
                await conn.execute(
                    "INSERT INTO stripe_customers (user_id, customer_id) VALUES ($1, $2 || $1)",
                    user, customer,
                )
                await conn.execute(
                    "INSERT INTO stripe_subscriptions (subscription_id, user_id, customer_id, tier, status) "
                    "VALUES ($1 || '-sub', $1, $2 || $1, 'pro', 'active')",
                    user, customer,
                )

        ours = {f"cus_free{stuck_free}", f"cus_none{no_quota}"}
        looked_up = []

        def list_subscriptions(customer, status, limit):
            if customer not in ours:
                # Leave every other row in this database alone.
                raise RuntimeError("not this test's customer")
            looked_up.append(customer)
            sub = {"items": {"data": [{"price": {"id": "price_pro"}}]}}
            return type("L", (), {"data": [type("S", (dict,), {"status": "active"})(sub)]})()

        from src.payments.stripe_service import stripe_service
        from src.usage.quota_service import QuotaService
        from .stripe_mock import mock_stripe

        with patch.object(
            self.sync_module, "get_quota_service", return_value=QuotaService()
        ), patch.object(mock_stripe.Subscription, "list", list_subscriptions), patch.object(
            stripe_service, "_api_key", "sk_test_reconcile"
        ), patch.object(
            stripe_service, "get_tier_for_price_id", return_value=SubscriptionTier.PRO
        ):
            summary = await self._service().reconcile_subscriptions()

        self.assertEqual(sorted(looked_up), sorted(ours))
        fixed = {d["user_id"] for d in summary["details"] if d.get("applied")}
        self.assertTrue({stuck_free, no_quota} <= fixed)
        self.assertNotIn(never_paid, {d.get("user_id") for d in summary["details"]})
        async with self.pool.acquire() as conn:
            tiers = dict(await conn.fetch(
                "SELECT user_id, tier FROM user_quotas WHERE user_id LIKE $1",
                self.user_id + "%",
            ))
        self.assertEqual(tiers, {stuck_free: "pro", no_quota: "pro", never_paid: "free"})


if __name__ == "__main__":
    unittest.main()
