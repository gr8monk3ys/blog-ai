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
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from src.types.payments import ChargeLink, LiveSubscription, SubscriptionTier, WebhookEventType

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
                "DELETE FROM stripe_webhook_events WHERE event_id LIKE $1", self.event_id + "%"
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

    async def test_checkout_customer_is_recorded_and_reused(self):
        """
        Checkout records the customer it makes in stripe_customers, so the next
        checkout and the webhooks find it here: Stripe's search can take up to
        a minute to return a new customer.
        """
        from src.payments.stripe_service import stripe_service

        service_globals = type(stripe_service).get_or_create_customer.__globals__
        created = []
        lagging_stripe = SimpleNamespace(Customer=SimpleNamespace(
            search=lambda query: SimpleNamespace(data=[]),
            create=lambda **kw: created.append(kw) or SimpleNamespace(id=f"cus_{self.user_id}"),
            retrieve=lambda customer_id: SimpleNamespace(id=customer_id),
        ))
        with patch.dict(service_globals, {"stripe": lagging_stripe}), patch.object(
            stripe_service, "_api_key", "sk_test_db"
        ):
            first = await stripe_service.get_or_create_customer(self.user_id)
            second = await stripe_service.get_or_create_customer(self.user_id)

        self.assertEqual((first, second), (f"cus_{self.user_id}",) * 2)
        self.assertEqual(len(created), 1)
        self.assertEqual(await self._service()._get_user_id_from_customer(first), self.user_id)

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


    # -- Refunds and lost disputes -------------------------------------------

    def _link(self, invoice_id, amount_refunded, refunded=False, period_end=1_900_000_000):
        return ChargeLink(
            charge_id=f"ch_{invoice_id}",
            amount=1900,
            amount_refunded=amount_refunded,
            refunded=refunded,
            invoice_id=invoice_id,
            subscription_id=self.sub_id,
            customer_id=f"cus_{self.user_id}",
            invoice_amount_paid=1900,
            period_end=period_end,
        )

    @property
    def sub_id(self):
        return f"sub_{self.user_id}"

    async def _deliver(self, service, events, links, live=None):
        from src.payments.stripe_service import stripe_service

        async def charge_link(charge_id):
            return links[charge_id]

        async def live_state(subscription_id):
            return live

        with patch.object(stripe_service, "retrieve_charge_link", charge_link), patch.object(
            stripe_service, "retrieve_subscription", live_state
        ), patch.object(
            stripe_service,
            "get_tier_for_price_id",
            lambda price_id: SubscriptionTier(price_id.removeprefix("price_")),
        ):
            return [await service.sync_webhook_event(dict(e)) for e in events]

    async def _payment_rows(self):
        async with self.pool.acquire() as conn:
            return {
                r["invoice_id"]: (r["amount_cents"], r["refunded_cents"], r["status"])
                for r in await conn.fetch(
                    "SELECT invoice_id, amount_cents, refunded_cents, status "
                    "FROM payments WHERE user_id = $1",
                    self.user_id,
                )
            }

    async def _record_subscription(self):
        async with self.pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO stripe_subscriptions (subscription_id, user_id, customer_id, tier, status) "
                "VALUES ($1, $2, $3, 'pro', 'active')",
                self.sub_id, self.user_id, f"cus_{self.user_id}",
            )

    async def test_refunds_land_on_the_invoice_row_and_never_exceed_the_amount_paid(self):
        await self._record_subscription()
        e = self.event_id
        paid = {
            "event_type": WebhookEventType.INVOICE_PAID.value, "user_id": self.user_id,
            "subscription_id": self.sub_id, "amount_paid": 1900,
        }
        refund = {"event_type": WebhookEventType.CHARGE_REFUNDED.value}
        links = {
            # Each delivery carries the charge's cumulative refunded amount, as
            # Stripe holds it when read; the last is above the charge (never
            # sent by Stripe, but the cap must hold) and one arrives late.
            "ch_a1": self._link("in_a", 500),
            "ch_a2": self._link("in_a", 5000),
            "ch_a3": self._link("in_a", 200),
            "ch_b": self._link("in_b", 700),
        }
        await self._deliver(self._service(), [
            {**paid, "event_id": f"{e}_paid_a", "invoice_id": "in_a"},
            {**refund, "event_id": f"{e}_r1", "charge_id": "ch_a1"},
            {**refund, "event_id": f"{e}_r2", "charge_id": "ch_a2"},
            {**refund, "event_id": f"{e}_r3", "charge_id": "ch_a3"},
            # The refund is processed before the invoice.paid it follows.
            {**refund, "event_id": f"{e}_r4", "charge_id": "ch_b"},
            {**paid, "event_id": f"{e}_paid_b", "invoice_id": "in_b"},
        ], links, LiveSubscription(
            id=self.sub_id, status="active", price_id="price_pro",
            current_period_end=1_900_000_000,
        ))

        self.assertEqual(await self._payment_rows(), {
            "in_a": (1900, 1900, "paid"),
            "in_b": (1900, 700, "paid"),
        })
        # Partial refunds (in_b) and over-the-amount figures never touched access.
        self.assertEqual(self.quota.grants, [(self.user_id, "free")])  # in_a: full refund

        async with self.pool.acquire() as conn:
            with self.assertRaises(Exception) as caught:
                await conn.execute(
                    "UPDATE payments SET refunded_cents = amount_cents + 1 "
                    "WHERE user_id = $1 AND invoice_id = 'in_a'",
                    self.user_id,
                )
        self.assertIn("payments_refunded_cents_within_amount", str(caught.exception))

    async def test_a_lost_dispute_revokes_the_period_until_a_renewal(self):
        """
        Stripe still reports the subscription active after a lost dispute; the
        subscription's own events and reconciliation must not re-grant the period.
        """
        await self._record_subscription()
        from src.usage.quota_service import QuotaService

        period_end = 1_900_000_000
        live = LiveSubscription(
            id=self.sub_id, status="active", price_id="price_pro", current_period_end=period_end
        )
        e = self.event_id
        dispute = {
            "event_type": WebhookEventType.CHARGE_DISPUTE_CLOSED.value,
            "event_id": f"{e}_dispute", "charge_id": "ch_in_c", "dispute_status": "lost",
        }
        updated = {
            "event_type": WebhookEventType.SUBSCRIPTION_UPDATED.value,
            "user_id": self.user_id, "subscription_id": self.sub_id,
        }
        links = {"ch_in_c": self._link("in_c", 0, period_end=period_end)}
        service = self._service()

        results = await self._deliver(service, [
            dispute,
            dispute,  # redelivered
            {**updated, "event_id": f"{e}_upd1"},
        ], links, live)

        self.assertEqual(results[0]["action"], "paid_access_revoked")
        self.assertEqual(results[1]["reason"], "duplicate_event")
        self.assertEqual(self.quota.grants, [(self.user_id, "free"), (self.user_id, "free")])
        self.assertEqual(await self._payment_rows(), {"in_c": (1900, 0, "dispute_lost")})
        async with self.pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT EXTRACT(EPOCH FROM revoked_through)::bigint AS through, revoked_invoice_id "
                "FROM stripe_subscriptions WHERE subscription_id = $1",
                self.sub_id,
            )
            await conn.execute(
                "INSERT INTO user_quotas (user_id, tier, period_start, period_end) "
                "VALUES ($1, 'pro', NOW(), NOW() + interval '30 days')",
                self.user_id,
            )
        self.assertEqual((row["through"], row["revoked_invoice_id"]), (period_end, "in_c"))

        # Nightly reconciliation sees an active pro subscription in Stripe.
        from src.payments.stripe_service import stripe_service
        from .stripe_mock import mock_stripe

        def list_subscriptions(customer, status, limit):
            if customer != f"cus_{self.user_id}":
                raise RuntimeError("not this test's customer")
            sub = type("S", (dict,), {})(
                {"items": {"data": [{"price": {"id": "price_pro"},
                                     "current_period_end": period_end}]}}
            )
            sub.status, sub.id = "active", self.sub_id
            return type("L", (), {"data": [sub]})()

        with patch.object(
            self.sync_module, "get_quota_service", return_value=QuotaService()
        ), patch.object(mock_stripe.Subscription, "list", list_subscriptions), patch.object(
            stripe_service, "_api_key", "sk_test_reconcile"
        ), patch.object(
            stripe_service, "get_tier_for_price_id", return_value=SubscriptionTier.PRO
        ):
            await service.reconcile_subscriptions()
        async with self.pool.acquire() as conn:
            tier = await conn.fetchval(
                "SELECT tier FROM user_quotas WHERE user_id = $1", self.user_id
            )
        self.assertEqual(tier, "free")

        # Stripe renews: a newer invoice pays the next period, and access returns.
        renewed = live.model_copy(update={"current_period_end": period_end + 2_592_000})
        await self._deliver(service, [{**updated, "event_id": f"{e}_upd2"}], links, renewed)
        self.assertEqual(self.quota.grants[-1], (self.user_id, "pro"))


    async def test_subscription_update_reaches_the_stored_row(self):
        subscription_id = f"sub_{self.user_id}"
        async with self.pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO stripe_subscriptions (subscription_id, user_id, tier, status) "
                "VALUES ($1, $2, 'pro', 'active')",
                subscription_id,
                self.user_id,
            )

        with patch.object(self.sync_module.logger, "error") as logged:
            await self._service()._update_subscription_record(
                subscription_id, "free", "canceled", True
            )

        logged.assert_not_called()
        async with self.pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT tier, status, cancel_at_period_end FROM stripe_subscriptions "
                "WHERE subscription_id = $1",
                subscription_id,
            )
        self.assertEqual(
            (row["tier"], row["status"], row["cancel_at_period_end"]), ("free", "canceled", True)
        )


if __name__ == "__main__":
    unittest.main()
