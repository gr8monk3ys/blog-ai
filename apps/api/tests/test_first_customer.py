"""
Tests for the first-paid-subscription side effects: the founder's thank-you
email and the Customers sheet row. Both are courtesy side effects, so the
Stripe webhook result must never depend on them.
"""

import importlib
import os
import sys
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from .stripe_mock import install_mock_stripe

install_mock_stripe()

from src.payments import first_customer
from src.types.payments import LiveSubscription
from src.types.payments import SubscriptionTier as PlanTier

EXPECTED_BODY = (
    "Hi {name},\n"
    "\n"
    "Thanks for subscribing to Blog AI. You're one of our first paying customers, "
    "and that means a lot to me.\n"
    "\n"
    "If anything is confusing or broken, just reply to this email. It comes straight "
    "to me, and I read every one.\n"
    "\n"
    "Lorenzo\n"
    "Founder, Blog AI\n"
)

CHECKOUT = {
    "event_type": "checkout.session.completed",
    "event_id": "evt_first",
    "user_id": "user-123",
    "customer_id": "cus_123",
    "subscription_id": "sub_123",
    "mode": "subscription",
    "payment_status": "paid",
    "customer_email": "ada@example.com",
    "customer_name": "Ada Lovelace",
    "amount_total": 1900,
    "currency": "usd",
}

EMAIL_ON = {
    "CUSTOMER_WELCOME_ENABLED": "true",
    "RESEND_API_KEY": "re_test",
    "CUSTOMER_WELCOME_FROM": "Lorenzo <lorenzo@example.com>",
}
SHEET_ON = {
    "CUSTOMERS_SHEET_WEBHOOK_URL": "https://sheet.example/hook",
    "CUSTOMERS_SHEET_TOKEN": "sheet-token",
}
ALL_OFF = {
    "CUSTOMER_WELCOME_ENABLED": "",
    "CUSTOMERS_SHEET_WEBHOOK_URL": "",
}


def fake_http_client(post=None):
    """A stand-in for httpx.AsyncClient that records every POST."""
    client = MagicMock()
    response = MagicMock()
    response.raise_for_status = MagicMock()
    client.post = post or AsyncMock(return_value=response)
    factory = MagicMock()
    factory.return_value.__aenter__ = AsyncMock(return_value=client)
    factory.return_value.__aexit__ = AsyncMock(return_value=False)
    return factory, client


def posts_to(client, url):
    return [c for c in client.post.call_args_list if c.args and c.args[0] == url]


class TestWelcomeEmailText(unittest.TestCase):
    def test_subject_and_exact_body_with_first_name(self):
        subject, body = first_customer.build_welcome_email("Ada Lovelace")
        self.assertEqual(subject, "Thanks for subscribing to Blog AI")
        self.assertEqual(body, EXPECTED_BODY.format(name="Ada"))

    def test_falls_back_to_there_without_a_name(self):
        for name in (None, "", "   "):
            _, body = first_customer.build_welcome_email(name)
            self.assertEqual(body, EXPECTED_BODY.format(name="there"))


class TestNotifyFirstPaidSubscription(unittest.IsolatedAsyncioTestCase):
    async def test_flag_off_and_no_sheet_sends_nothing(self):
        factory, client = fake_http_client()
        with patch.dict(os.environ, ALL_OFF), patch.object(
            first_customer.httpx, "AsyncClient", factory
        ):
            await first_customer.notify_first_paid_subscription(CHECKOUT, "pro")
        client.post.assert_not_called()

    async def test_flag_on_sends_email_with_reply_to_and_exact_text(self):
        factory, client = fake_http_client()
        with patch.dict(os.environ, {**ALL_OFF, **EMAIL_ON}), patch.object(
            first_customer.httpx, "AsyncClient", factory
        ):
            await first_customer.notify_first_paid_subscription(CHECKOUT, "pro")

        calls = posts_to(client, "https://api.resend.com/emails")
        self.assertEqual(len(calls), 1)
        sent = calls[0].kwargs["json"]
        self.assertEqual(sent["to"], ["ada@example.com"])
        self.assertEqual(sent["from"], "Lorenzo <lorenzo@example.com>")
        self.assertEqual(sent["reply_to"], "lorenzosca7@gmail.com")
        self.assertEqual(sent["subject"], "Thanks for subscribing to Blog AI")
        self.assertEqual(sent["text"], EXPECTED_BODY.format(name="Ada"))
        self.assertEqual(calls[0].kwargs["headers"]["Authorization"], "Bearer re_test")

    async def test_flag_on_uses_there_when_stripe_has_no_name(self):
        factory, client = fake_http_client()
        event = {**CHECKOUT, "customer_name": None}
        with patch.dict(os.environ, {**ALL_OFF, **EMAIL_ON}), patch.object(
            first_customer.httpx, "AsyncClient", factory
        ):
            await first_customer.notify_first_paid_subscription(event, "pro")
        sent = posts_to(client, "https://api.resend.com/emails")[0].kwargs["json"]
        self.assertEqual(sent["text"], EXPECTED_BODY.format(name="there"))

    async def test_sheet_url_set_posts_one_row_with_token(self):
        factory, client = fake_http_client()
        with patch.dict(os.environ, {**ALL_OFF, **SHEET_ON}), patch.object(
            first_customer.httpx, "AsyncClient", factory
        ):
            await first_customer.notify_first_paid_subscription(CHECKOUT, "pro")

        self.assertEqual(client.post.call_count, 1)
        calls = posts_to(client, "https://sheet.example/hook")
        self.assertEqual(len(calls), 1)
        row = calls[0].kwargs["json"]
        self.assertEqual(row["token"], "sheet-token")
        self.assertEqual(row["app"], "Blog AI")
        self.assertEqual(row["name"], "Ada Lovelace")
        self.assertEqual(row["email"], "ada@example.com")
        self.assertEqual(row["plan"], "pro")
        self.assertEqual(row["amount"], "19.00")
        self.assertEqual(row["currency"], "usd")
        self.assertEqual(row["stripeCustomerId"], "cus_123")
        self.assertRegex(row["date"], r"^\d{4}-\d{2}-\d{2}")

    async def test_http_errors_are_swallowed(self):
        factory, client = fake_http_client(post=AsyncMock(side_effect=RuntimeError("down")))
        with patch.dict(os.environ, {**EMAIL_ON, **SHEET_ON}), patch.object(
            first_customer.httpx, "AsyncClient", factory
        ):
            await first_customer.notify_first_paid_subscription(CHECKOUT, "pro")
        # Both were attempted; neither failure stopped the other.
        self.assertEqual(client.post.call_count, 2)


def get_sync_module():
    install_mock_stripe()
    for name in ("src.payments.subscription_sync", "src.payments"):
        sys.modules.pop(name, None)
    import src.payments.subscription_sync as sync_module

    sync_module._sync_service = None
    return sync_module


class TestSyncHooksFirstPaidSubscription(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.sync_module = get_sync_module()
        self.service = self.sync_module.SubscriptionSyncService()
        self.service._use_db = True
        self.service._store_customer_mapping = AsyncMock()
        self.service._store_subscription_mapping = AsyncMock()
        # Stripe reports the subscription live and paid; its price maps to Pro.
        self.service._retrieve_live_subscription = AsyncMock(
            return_value=LiveSubscription(id="sub_123", status="active", price_id="price_pro")
        )
        self.service._is_revoked = AsyncMock(return_value=False)
        self.service._record_processed_event = AsyncMock()
        self.setUpTierByPrice()

    def _patches(self, *, processed=False, earlier_checkout=False):
        async def fetchrow(query, *args):
            # The event claim is an insert that returns nothing for a replay.
            if "INSERT INTO stripe_webhook_events" in query:
                return None if processed else {"event_id": args[0]}
            if "checkout.session.completed" in query:
                return {"?column?": 1} if earlier_checkout else None
            return None

        notify = AsyncMock()
        return (
            patch.object(self.sync_module, "db_fetchrow", AsyncMock(side_effect=fetchrow)),
            patch.object(self.sync_module, "get_quota_service", MagicMock(return_value=AsyncMock())),
            patch.object(self.sync_module, "notify_first_paid_subscription", notify),
            notify,
        )

    def setUpTierByPrice(self):
        stripe_service = importlib.import_module("src.payments.stripe_service").stripe_service
        patcher = patch.object(
            stripe_service, "get_tier_for_price_id", lambda price_id: PlanTier(price_id.removeprefix("price_"))
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    async def _run(self, event, **kwargs):
        p_db, p_quota, p_notify, notify = self._patches(**kwargs)
        with p_db, p_quota, p_notify:
            result = await self.service.sync_webhook_event(event)
        return result, notify

    async def test_first_paid_checkout_notifies_once_with_plan(self):
        result, notify = await self._run(dict(CHECKOUT))
        self.assertTrue(result["synced"])
        notify.assert_awaited_once()
        self.assertEqual(notify.await_args.args[1], "pro")

    async def test_replayed_event_does_not_notify_again(self):
        result, notify = await self._run(dict(CHECKOUT), processed=True)
        self.assertEqual(result["reason"], "duplicate_event")
        notify.assert_not_awaited()

    async def test_second_subscription_for_same_user_is_not_first(self):
        _, notify = await self._run(dict(CHECKOUT), earlier_checkout=True)
        notify.assert_not_awaited()

    async def test_unpaid_checkout_is_not_a_paid_subscription(self):
        _, notify = await self._run({**CHECKOUT, "payment_status": "no_payment_required"})
        notify.assert_not_awaited()

    async def test_renewal_and_plan_change_do_not_notify(self):
        for event_type in ("invoice.paid", "customer.subscription.updated"):
            event = {
                "event_type": event_type,
                "event_id": f"evt_{event_type}",
                "user_id": "user-123",
                "customer_id": "cus_123",
                "subscription_id": "sub_123",
                "status": "active",
                "tier": "pro",
            }
            self.service._update_subscription_record = AsyncMock()
            self.service._update_subscription_payment_status = AsyncMock()
            self.service._record_payment = AsyncMock()
            _, notify = await self._run(event)
            notify.assert_not_awaited()

    async def test_side_effect_failure_does_not_change_webhook_result(self):
        p_db, p_quota, _, _ = self._patches()
        boom = AsyncMock(side_effect=RuntimeError("boom"))
        with p_db, p_quota, patch.object(self.sync_module, "notify_first_paid_subscription", boom):
            result = await self.service.sync_webhook_event(dict(CHECKOUT))
        self.assertTrue(result["synced"])
        self.assertEqual(result["action"], "tier_activated_from_checkout")

    async def test_real_http_failure_still_syncs(self):
        p_db, p_quota, _, _ = self._patches()
        factory, _ = fake_http_client(post=AsyncMock(side_effect=RuntimeError("down")))
        with p_db, p_quota, patch.dict(os.environ, {**EMAIL_ON, **SHEET_ON}), patch.object(
            first_customer.httpx, "AsyncClient", factory
        ):
            result = await self.service.sync_webhook_event(dict(CHECKOUT))
        self.assertTrue(result["synced"])


class TestStripeServiceCheckoutFields(unittest.TestCase):
    def test_checkout_result_carries_customer_and_amount(self):
        from src.payments.stripe_service import StripeService

        from .stripe_mock import mock_stripe

        mock_stripe.Webhook.construct_event.side_effect = None
        mock_stripe.Webhook.construct_event.return_value = {
            "id": "evt_1",
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "customer": "cus_123",
                    "subscription": "sub_123",
                    "metadata": {"user_id": "user-123"},
                    "mode": "subscription",
                    "payment_status": "paid",
                    "amount_total": 1900,
                    "currency": "usd",
                    "customer_details": {"email": "ada@example.com", "name": "Ada Lovelace"},
                }
            },
        }
        env = {"STRIPE_SECRET_KEY": "sk_test_1", "STRIPE_WEBHOOK_SECRET": "whsec_1"}
        with patch.dict(os.environ, env, clear=True):
            result = StripeService().handle_webhook(b"{}", "sig")
        self.assertEqual(result["mode"], "subscription")
        self.assertEqual(result["payment_status"], "paid")
        self.assertEqual(result["amount_total"], 1900)
        self.assertEqual(result["currency"], "usd")
        self.assertEqual(result["customer_email"], "ada@example.com")
        self.assertEqual(result["customer_name"], "Ada Lovelace")


if __name__ == "__main__":
    unittest.main()
