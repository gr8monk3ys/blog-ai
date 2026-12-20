"""
Tests for the subscription sync service.

This module tests the SubscriptionSyncService which handles syncing
Stripe webhook events to Postgres database state.
"""

import os
import sys
import unittest
from datetime import datetime
from unittest.mock import AsyncMock, MagicMock, patch

# Add the src directory to the path so we can import the modules
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

# Mock stripe module before any imports that might use it (shared across tests).
from .stripe_mock import install_mock_stripe, mock_stripe

install_mock_stripe()

import importlib
from contextlib import contextmanager

from src.types.payments import LiveSubscription, WebhookEventType
from src.types.payments import SubscriptionTier as PlanTier
from src.types.usage import SubscriptionTier


def stub_live(service, status, price_id=None, subscription_id="sub_test123", cancel=False):
    """Make Stripe report this live state for any subscription the service retrieves."""
    service._retrieve_live_subscription = AsyncMock(
        return_value=LiveSubscription(
            id=subscription_id,
            status=status,
            price_id=price_id,
            cancel_at_period_end=cancel,
        )
    )
    return service._retrieve_live_subscription


@contextmanager
def tier_by_price():
    """Map price ids like "price_pro" to their tier, as configured price ids would."""
    stripe_service = importlib.import_module("src.payments.stripe_service").stripe_service

    def tier(price_id):
        try:
            return PlanTier(price_id.removeprefix("price_"))
        except ValueError:
            return PlanTier.FREE

    with patch.object(stripe_service, "get_tier_for_price_id", tier):
        yield


def get_sync_module():
    """Get the subscription_sync module with proper cleanup."""
    # Ensure Stripe mock is installed even if other modules modified sys.modules.
    install_mock_stripe()
    # Clear any cached module to ensure fresh import
    if "src.payments.subscription_sync" in sys.modules:
        del sys.modules["src.payments.subscription_sync"]
    if "src.payments" in sys.modules:
        del sys.modules["src.payments"]

    import src.payments.subscription_sync as sync_module
    sync_module._sync_service = None
    return sync_module


class TestTierMapping(unittest.TestCase):
    """Tests for tier mapping between payments and usage types."""

    def test_map_valid_free_tier(self):
        """Valid 'free' tier string maps correctly."""
        sync_module = get_sync_module()
        result = sync_module._map_payments_tier_to_usage_tier("free")
        self.assertEqual(result, SubscriptionTier.FREE)

    def test_map_valid_starter_tier(self):
        """Valid 'starter' tier string maps correctly."""
        sync_module = get_sync_module()
        result = sync_module._map_payments_tier_to_usage_tier("starter")
        self.assertEqual(result, SubscriptionTier.STARTER)

    def test_map_valid_pro_tier(self):
        """Valid 'pro' tier string maps correctly."""
        sync_module = get_sync_module()
        result = sync_module._map_payments_tier_to_usage_tier("pro")
        self.assertEqual(result, SubscriptionTier.PRO)

    def test_map_valid_business_tier(self):
        """Valid 'business' tier string maps correctly."""
        sync_module = get_sync_module()
        result = sync_module._map_payments_tier_to_usage_tier("business")
        self.assertEqual(result, SubscriptionTier.BUSINESS)

    def test_map_unknown_tier_defaults_to_free(self):
        """Unknown tier string defaults to FREE."""
        sync_module = get_sync_module()
        result = sync_module._map_payments_tier_to_usage_tier("unknown_tier")
        self.assertEqual(result, SubscriptionTier.FREE)

    def test_map_empty_tier_defaults_to_free(self):
        """Empty tier string defaults to FREE."""
        sync_module = get_sync_module()
        result = sync_module._map_payments_tier_to_usage_tier("")
        self.assertEqual(result, SubscriptionTier.FREE)

    def test_map_uppercase_tier_defaults_to_free(self):
        """Uppercase tier string is not recognized (case-sensitive)."""
        sync_module = get_sync_module()
        result = sync_module._map_payments_tier_to_usage_tier("PRO")
        self.assertEqual(result, SubscriptionTier.FREE)


class TestSubscriptionSyncServiceInit(unittest.TestCase):
    """Tests for SubscriptionSyncService initialization."""

    def test_init_without_db_config(self):
        """Service initializes without DB when not configured."""
        with patch.dict(os.environ, {}, clear=True):
            sync_module = get_sync_module()
            service = sync_module.SubscriptionSyncService()
            self.assertFalse(service._use_db)

    def test_init_with_db_config(self):
        """Service initializes with DB when configured."""
        with patch.dict(os.environ, {"DATABASE_URL": "postgresql://test:test@localhost:5432/test"}, clear=True):
            sync_module = get_sync_module()
            service = sync_module.SubscriptionSyncService()
            self.assertTrue(service._use_db)


class TestSyncWebhookEventRouting(unittest.IsolatedAsyncioTestCase):
    """Tests for webhook event routing in sync_webhook_event."""

    def setUp(self):
        """Set up test fixtures."""
        self.sync_module = get_sync_module()

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_route_checkout_completed(self, mock_get_quota):
        """Checkout completed event routes to correct handler."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._store_customer_mapping = AsyncMock()
        service._claim_event = AsyncMock(return_value=True)
        # Stripe says the first payment has not gone through yet.
        stub_live(service, "incomplete", "price_pro")

        webhook_result = {
            "event_type": WebhookEventType.CHECKOUT_COMPLETED.value,
            "user_id": "user-123",
            "customer_id": "cus_test123",
            "subscription_id": "sub_test123",
        }

        with tier_by_price():
            result = await service.sync_webhook_event(webhook_result)

        self.assertTrue(result["synced"])
        self.assertEqual(result["event_type"], "checkout.session.completed")
        self.assertEqual(result["action"], "customer_mapping_stored")
        service._store_customer_mapping.assert_called_once_with("user-123", "cus_test123")
        mock_get_quota.return_value.set_user_tier.assert_not_called()

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_route_subscription_created(self, mock_get_quota):
        """Subscription created event routes to correct handler."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()
        service._store_subscription_mapping = AsyncMock()
        stub_live(service, "active", "price_pro")

        webhook_result = {
            "event_type": WebhookEventType.SUBSCRIPTION_CREATED.value,
            "user_id": "user-123",
            "customer_id": "cus_test123",
            "subscription_id": "sub_test123",
            "tier": "pro",
        }

        with tier_by_price():
            result = await service.sync_webhook_event(webhook_result)

        self.assertTrue(result["synced"])
        self.assertEqual(result["event_type"], "customer.subscription.created")
        self.assertEqual(result["tier"], "pro")
        self.assertEqual(result["action"], "tier_activated")
        mock_quota_service.set_user_tier.assert_called_once_with(
            "user-123", SubscriptionTier.PRO
        )

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_route_subscription_updated(self, mock_get_quota):
        """Subscription updated event routes to correct handler."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()
        stub_live(service, "active", "price_business")

        webhook_result = {
            "event_type": WebhookEventType.SUBSCRIPTION_UPDATED.value,
            "user_id": "user-123",
            "subscription_id": "sub_test123",
            "tier": "business",
            "status": "active",
            "cancel_at_period_end": False,
        }

        with tier_by_price():
            result = await service.sync_webhook_event(webhook_result)

        self.assertTrue(result["synced"])
        self.assertEqual(result["event_type"], "customer.subscription.updated")
        self.assertEqual(result["tier"], "business")
        self.assertEqual(result["action"], "tier_updated")

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_route_subscription_deleted(self, mock_get_quota):
        """Subscription deleted event routes to correct handler."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._mark_subscription_cancelled = AsyncMock()
        service._claim_event = AsyncMock(return_value=True)
        stub_live(service, "canceled", "price_pro")

        webhook_result = {
            "event_type": WebhookEventType.SUBSCRIPTION_DELETED.value,
            "user_id": "user-123",
            "subscription_id": "sub_test123",
        }

        with tier_by_price():
            result = await service.sync_webhook_event(webhook_result)

        self.assertTrue(result["synced"])
        self.assertEqual(result["event_type"], "customer.subscription.deleted")
        self.assertEqual(result["tier"], "free")
        self.assertEqual(result["action"], "downgraded_to_free")
        mock_quota_service.set_user_tier.assert_called_once_with(
            "user-123", SubscriptionTier.FREE
        )

    async def test_route_invoice_paid(self):
        """Invoice paid event routes to correct handler."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._record_payment = AsyncMock()

        webhook_result = {
            "event_type": WebhookEventType.INVOICE_PAID.value,
            "user_id": "user-123",
            "subscription_id": "sub_test123",
            "invoice_id": "in_test123",
            "amount_paid": 4900,
        }

        result = await service.sync_webhook_event(webhook_result)

        self.assertTrue(result["synced"])
        self.assertEqual(result["event_type"], "invoice.paid")
        self.assertEqual(result["amount_paid"], 4900)
        self.assertEqual(result["action"], "payment_recorded")
        service._record_payment.assert_called_once_with(
            "user-123", "sub_test123", 4900, "in_test123"
        )

    async def test_route_invoice_payment_failed(self):
        """Invoice payment failed event routes to correct handler."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._record_payment_failure = AsyncMock()

        webhook_result = {
            "event_type": WebhookEventType.INVOICE_PAYMENT_FAILED.value,
            "user_id": "user-123",
            "subscription_id": "sub_test123",
            "attempt_count": 2,
        }

        result = await service.sync_webhook_event(webhook_result)

        self.assertTrue(result["synced"])
        self.assertEqual(result["event_type"], "invoice.payment_failed")
        self.assertEqual(result["attempt_count"], 2)
        self.assertEqual(result["action"], "payment_failure_recorded")
        service._record_payment_failure.assert_called_once_with(
            "user-123", "sub_test123", 2
        )

    async def test_route_unhandled_event_type(self):
        """Unhandled event type returns not synced."""
        service = self.sync_module.SubscriptionSyncService()

        webhook_result = {
            "event_type": "some.unknown.event",
            "user_id": "user-123",
        }

        result = await service.sync_webhook_event(webhook_result)

        self.assertFalse(result["synced"])
        self.assertEqual(result["reason"], "unhandled_event_type")
        self.assertEqual(result["event_type"], "some.unknown.event")


class TestNoUserIdFallback(unittest.IsolatedAsyncioTestCase):
    """Tests for fallback behavior when user_id is not in metadata."""

    def setUp(self):
        """Set up test fixtures."""
        self.sync_module = get_sync_module()

    async def test_no_user_id_returns_not_synced(self):
        """Missing user_id with no customer_id returns not synced."""
        service = self.sync_module.SubscriptionSyncService()

        webhook_result = {
            "event_type": WebhookEventType.SUBSCRIPTION_CREATED.value,
        }

        result = await service.sync_webhook_event(webhook_result)

        self.assertFalse(result["synced"])
        self.assertEqual(result["reason"], "no_user_id")

    async def test_lookup_user_from_db_customer_mapping(self):
        """User ID is looked up from database customer mapping."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch("src.payments.subscription_sync.db_fetchrow", new=AsyncMock(return_value={"user_id": "user-from-db"})) as mock_db_fetchrow:
            result = await service._get_user_id_from_customer("cus_test123")

        self.assertEqual(result, "user-from-db")
        self.assertTrue(mock_db_fetchrow.await_count >= 1)

    async def test_lookup_user_from_stripe_when_no_db_mapping(self):
        """User ID falls back to Stripe customer metadata when no DB mapping."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        # Mock DB returning no mapping
        with patch("src.payments.subscription_sync.db_fetchrow", new=AsyncMock(return_value=None)):
            # Mock Stripe customer lookup
            mock_customer = {"metadata": {"user_id": "user-from-stripe"}}
            mock_stripe.Customer.retrieve.return_value = mock_customer
            mock_stripe.api_key = "test_key"

            result = await service._get_user_id_from_customer("cus_test123")

        self.assertEqual(result, "user-from-stripe")

    async def test_db_disabled_falls_back_to_stripe(self):
        """Without DB configured, falls back to Stripe lookup."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = False

        mock_customer = {"metadata": {"user_id": "user-from-stripe"}}
        mock_stripe.Customer.retrieve.return_value = mock_customer
        mock_stripe.api_key = "test_key"

        result = await service._get_user_id_from_customer("cus_test123")

        self.assertEqual(result, "user-from-stripe")

    async def test_returns_none_when_lookup_fails(self):
        """Returns None when all lookup methods fail."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        # Mock Stripe also failing
        mock_stripe.Customer.retrieve.side_effect = Exception("Stripe error")
        mock_stripe.api_key = "test_key"

        with patch("src.payments.subscription_sync.db_fetchrow", new=AsyncMock(side_effect=Exception("DB error"))):
            result = await service._get_user_id_from_customer("cus_test123")

        self.assertIsNone(result)


class TestCheckoutCompletedHandler(unittest.IsolatedAsyncioTestCase):
    """Tests for _handle_checkout_completed method."""

    def setUp(self):
        """Set up test fixtures."""
        self.sync_module = get_sync_module()

    async def test_stores_customer_mapping(self):
        """Handler stores customer mapping in database."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._store_customer_mapping = AsyncMock()
        stub_live(service, "incomplete")

        webhook_result = {
            "customer_id": "cus_test123",
            "subscription_id": "sub_test123",
        }

        result = await service._handle_checkout_completed("user-123", webhook_result)

        service._store_customer_mapping.assert_called_once_with("user-123", "cus_test123")
        self.assertTrue(result["synced"])
        self.assertEqual(result["user_id"], "user-123")

    async def test_skips_mapping_without_customer_id(self):
        """Handler skips mapping storage when customer_id is missing."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._store_customer_mapping = AsyncMock()
        stub_live(service, "incomplete")

        webhook_result = {
            "subscription_id": "sub_test123",
        }

        result = await service._handle_checkout_completed("user-123", webhook_result)

        service._store_customer_mapping.assert_not_called()
        self.assertTrue(result["synced"])

    async def test_skips_mapping_without_db(self):
        """Handler skips mapping storage when DB not configured."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = False
        service._store_customer_mapping = AsyncMock()
        stub_live(service, "incomplete")

        webhook_result = {
            "customer_id": "cus_test123",
            "subscription_id": "sub_test123",
        }

        result = await service._handle_checkout_completed("user-123", webhook_result)

        service._store_customer_mapping.assert_not_called()
        self.assertTrue(result["synced"])


class TestSubscriptionCreatedHandler(unittest.IsolatedAsyncioTestCase):
    """Tests for _handle_subscription_created method."""

    def setUp(self):
        """Set up test fixtures."""
        self.sync_module = get_sync_module()

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_sets_user_tier(self, mock_get_quota):
        """Handler sets user tier via quota service."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()
        service._store_subscription_mapping = AsyncMock()

        webhook_result = {
            "tier": "starter",
            "subscription_id": "sub_test123",
            "customer_id": "cus_test123",
        }

        result = await service._handle_subscription_created("user-123", webhook_result)

        mock_quota_service.set_user_tier.assert_called_once_with(
            "user-123", SubscriptionTier.STARTER
        )
        self.assertEqual(result["tier"], "starter")
        self.assertEqual(result["action"], "tier_activated")

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_defaults_to_free_tier(self, mock_get_quota):
        """Handler defaults to free tier when not specified."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()

        webhook_result = {
            "subscription_id": "sub_test123",
        }

        result = await service._handle_subscription_created("user-123", webhook_result)

        mock_quota_service.set_user_tier.assert_called_once_with(
            "user-123", SubscriptionTier.FREE
        )
        self.assertEqual(result["tier"], "free")

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_stores_subscription_mapping(self, mock_get_quota):
        """Handler stores subscription mapping when DB configured."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._store_subscription_mapping = AsyncMock()

        webhook_result = {
            "tier": "pro",
            "subscription_id": "sub_test123",
            "customer_id": "cus_test123",
        }

        await service._handle_subscription_created("user-123", webhook_result)

        service._store_subscription_mapping.assert_called_once_with(
            "user-123", "sub_test123", "cus_test123", "pro", "active"
        )


class TestSubscriptionUpdatedHandler(unittest.IsolatedAsyncioTestCase):
    """Tests for _handle_subscription_updated method."""

    def setUp(self):
        """Set up test fixtures."""
        self.sync_module = get_sync_module()

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_updates_tier_for_active_subscription(self, mock_get_quota):
        """Handler updates tier for active subscriptions."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()

        webhook_result = {
            "tier": "business",
            "status": "active",
            "cancel_at_period_end": False,
        }

        result = await service._handle_subscription_updated("user-123", webhook_result)

        mock_quota_service.set_user_tier.assert_called_once_with(
            "user-123", SubscriptionTier.BUSINESS
        )
        self.assertEqual(result["tier"], "business")
        self.assertEqual(result["action"], "tier_updated")

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_updates_tier_for_trialing_subscription(self, mock_get_quota):
        """Handler updates tier for trialing subscriptions."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()

        webhook_result = {
            "tier": "pro",
            "status": "trialing",
            "cancel_at_period_end": False,
        }

        result = await service._handle_subscription_updated("user-123", webhook_result)

        mock_quota_service.set_user_tier.assert_called_once_with(
            "user-123", SubscriptionTier.PRO
        )
        self.assertEqual(result["action"], "tier_updated")

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_handles_cancellation_scheduled(self, mock_get_quota):
        """Handler notes when cancellation is scheduled."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()

        webhook_result = {
            "tier": "pro",
            "status": "active",
            "cancel_at_period_end": True,
        }

        result = await service._handle_subscription_updated("user-123", webhook_result)

        self.assertEqual(result["action"], "tier_updated_cancellation_scheduled")
        self.assertTrue(result["cancel_at_period_end"])

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_does_not_update_tier_for_past_due(self, mock_get_quota):
        """Handler does not update tier via quota service for past_due status."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()

        webhook_result = {
            "tier": "pro",
            "status": "past_due",
            "cancel_at_period_end": False,
        }

        result = await service._handle_subscription_updated("user-123", webhook_result)

        # Should not call set_user_tier for non-active status
        mock_quota_service.set_user_tier.assert_not_called()
        self.assertEqual(result["action"], "grace_period_started")


class TestSubscriptionDeletedHandler(unittest.IsolatedAsyncioTestCase):
    """Tests for _handle_subscription_deleted method."""

    def setUp(self):
        """Set up test fixtures."""
        self.sync_module = get_sync_module()

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_downgrades_to_free(self, mock_get_quota):
        """Handler downgrades user to free tier."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._mark_subscription_cancelled = AsyncMock()

        webhook_result = {
            "subscription_id": "sub_test123",
        }

        result = await service._handle_subscription_deleted("user-123", webhook_result)

        mock_quota_service.set_user_tier.assert_called_once_with(
            "user-123", SubscriptionTier.FREE
        )
        self.assertEqual(result["tier"], "free")
        self.assertEqual(result["action"], "downgraded_to_free")

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_marks_subscription_cancelled(self, mock_get_quota):
        """Handler marks subscription as cancelled in database."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._mark_subscription_cancelled = AsyncMock()

        webhook_result = {
            "subscription_id": "sub_test123",
        }

        await service._handle_subscription_deleted("user-123", webhook_result)

        service._mark_subscription_cancelled.assert_called_once_with("sub_test123")


class TestInvoicePaidHandler(unittest.IsolatedAsyncioTestCase):
    """Tests for _handle_invoice_paid method."""

    def setUp(self):
        """Set up test fixtures."""
        self.sync_module = get_sync_module()

    async def test_records_payment(self):
        """Handler records payment in database."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._record_payment = AsyncMock()

        webhook_result = {
            "subscription_id": "sub_test123",
            "invoice_id": "in_test123",
            "amount_paid": 4900,
        }

        result = await service._handle_invoice_paid("user-123", webhook_result)

        service._record_payment.assert_called_once_with(
            "user-123", "sub_test123", 4900, "in_test123"
        )
        self.assertEqual(result["amount_paid"], 4900)
        self.assertEqual(result["action"], "payment_recorded")

    async def test_defaults_amount_to_zero(self):
        """Handler defaults amount_paid to zero when not provided."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._record_payment = AsyncMock()

        webhook_result = {
            "subscription_id": "sub_test123",
        }

        result = await service._handle_invoice_paid("user-123", webhook_result)

        service._record_payment.assert_called_once_with("user-123", "sub_test123", 0, None)
        self.assertEqual(result["amount_paid"], 0)


class TestInvoicePaymentFailedHandler(unittest.IsolatedAsyncioTestCase):
    """Tests for _handle_invoice_payment_failed method."""

    def setUp(self):
        """Set up test fixtures."""
        self.sync_module = get_sync_module()

    async def test_records_payment_failure(self):
        """Handler records payment failure in database."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._record_payment_failure = AsyncMock()

        webhook_result = {
            "subscription_id": "sub_test123",
            "attempt_count": 3,
        }

        result = await service._handle_invoice_payment_failed("user-123", webhook_result)

        service._record_payment_failure.assert_called_once_with(
            "user-123", "sub_test123", 3
        )
        self.assertEqual(result["attempt_count"], 3)
        self.assertEqual(result["action"], "payment_failure_recorded")

    async def test_defaults_attempt_count_to_one(self):
        """Handler defaults attempt_count to 1 when not provided."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        service._record_payment_failure = AsyncMock()

        webhook_result = {
            "subscription_id": "sub_test123",
        }

        result = await service._handle_invoice_payment_failed("user-123", webhook_result)

        service._record_payment_failure.assert_called_once_with(
            "user-123", "sub_test123", 1
        )
        self.assertEqual(result["attempt_count"], 1)


class TestDatabaseOperations(unittest.IsolatedAsyncioTestCase):
    """Tests for database storage operations (Postgres)."""

    def setUp(self):
        """Set up test fixtures."""
        self.sync_module = get_sync_module()

    async def test_store_customer_mapping_executes_upsert(self):
        """_store_customer_mapping writes an upsert to stripe_customers."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch("src.payments.subscription_sync.db_execute", new=AsyncMock()) as mock_db_execute:
            await service._store_customer_mapping("user-123", "cus_test123")

        self.assertTrue(mock_db_execute.await_count >= 1)
        sql = mock_db_execute.await_args.args[0]
        self.assertIn("stripe_customers", sql)
        self.assertIn("user-123", mock_db_execute.await_args.args)
        self.assertIn("cus_test123", mock_db_execute.await_args.args)

    async def test_store_customer_mapping_handles_error(self):
        """_store_customer_mapping handles database errors gracefully."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch("src.payments.subscription_sync.db_execute", new=AsyncMock(side_effect=Exception("DB error"))):
            # Should not raise
            await service._store_customer_mapping("user-123", "cus_test123")

    async def test_store_customer_mapping_skips_without_db(self):
        """_store_customer_mapping does nothing when DB is disabled."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = False

        with patch("src.payments.subscription_sync.db_execute", new=AsyncMock()) as mock_db_execute:
            await service._store_customer_mapping("user-123", "cus_test123")
            mock_db_execute.assert_not_awaited()

    async def test_store_subscription_mapping_executes_upsert(self):
        """_store_subscription_mapping writes an upsert to stripe_subscriptions."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch("src.payments.subscription_sync.db_execute", new=AsyncMock()) as mock_db_execute:
            await service._store_subscription_mapping(
                "user-123", "sub_test123", "cus_test123", "pro"
            )

        self.assertTrue(mock_db_execute.await_count >= 1)
        sql = mock_db_execute.await_args.args[0]
        self.assertIn("stripe_subscriptions", sql)
        self.assertIn("sub_test123", mock_db_execute.await_args.args)
        self.assertIn("user-123", mock_db_execute.await_args.args)

    async def test_mark_subscription_cancelled_updates_status(self):
        """_mark_subscription_cancelled updates subscription status."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch("src.payments.subscription_sync.db_execute", new=AsyncMock()) as mock_db_execute:
            await service._mark_subscription_cancelled("sub_test123")

        self.assertTrue(mock_db_execute.await_count >= 1)
        sql = mock_db_execute.await_args.args[0]
        self.assertIn("stripe_subscriptions", sql)
        self.assertIn("sub_test123", mock_db_execute.await_args.args)

    async def test_record_payment_inserts_payment(self):
        """_record_payment inserts payment record."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch("src.payments.subscription_sync.db_execute", new=AsyncMock()) as mock_db_execute:
            await service._record_payment("user-123", "sub_test123", 4900)

        self.assertTrue(mock_db_execute.await_count >= 1)
        sql = mock_db_execute.await_args.args[0]
        self.assertIn("payments", sql)
        self.assertIn("user-123", mock_db_execute.await_args.args)
        self.assertIn("sub_test123", mock_db_execute.await_args.args)
        self.assertIn(4900, mock_db_execute.await_args.args)

    async def test_record_payment_failure_inserts_failure(self):
        """_record_payment_failure inserts failure record."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch("src.payments.subscription_sync.db_execute", new=AsyncMock()) as mock_db_execute:
            await service._record_payment_failure("user-123", "sub_test123", 2)

        self.assertTrue(mock_db_execute.await_count >= 1)
        sql = mock_db_execute.await_args.args[0]
        self.assertIn("payment_failures", sql)
        self.assertIn("user-123", mock_db_execute.await_args.args)
        self.assertIn("sub_test123", mock_db_execute.await_args.args)
        self.assertIn(2, mock_db_execute.await_args.args)


class TestDatabaseUnavailable(unittest.IsolatedAsyncioTestCase):
    """Tests for error handling when database is unavailable."""

    def setUp(self):
        """Set up test fixtures."""
        self.sync_module = get_sync_module()

    async def test_store_customer_mapping_logs_error(self):
        """Database error during customer mapping storage is logged."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch.object(self.sync_module, "logger") as mock_logger:
            with patch("src.payments.subscription_sync.db_execute", new=AsyncMock(side_effect=Exception("Connection failed"))):
                await service._store_customer_mapping("user-123", "cus_test123")
            mock_logger.error.assert_called_once()
            self.assertIn("Failed to store customer mapping", mock_logger.error.call_args[0][0])

    async def test_store_subscription_mapping_logs_error(self):
        """Database error during subscription mapping storage is logged."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch.object(self.sync_module, "logger") as mock_logger:
            with patch("src.payments.subscription_sync.db_execute", new=AsyncMock(side_effect=Exception("Connection failed"))):
                await service._store_subscription_mapping("user-123", "sub_test", "cus_test", "pro")
            mock_logger.error.assert_called_once()
            self.assertIn("Failed to store subscription mapping", mock_logger.error.call_args[0][0])

    async def test_mark_subscription_cancelled_logs_error(self):
        """Database error during subscription cancellation is logged."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch.object(self.sync_module, "logger") as mock_logger:
            with patch("src.payments.subscription_sync.db_execute", new=AsyncMock(side_effect=Exception("Connection failed"))):
                await service._mark_subscription_cancelled("sub_test123")
            mock_logger.error.assert_called_once()
            self.assertIn("Failed to mark subscription cancelled", mock_logger.error.call_args[0][0])

    async def test_record_payment_logs_error(self):
        """Database error during payment recording is logged."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch.object(self.sync_module, "logger") as mock_logger:
            with patch("src.payments.subscription_sync.db_execute", new=AsyncMock(side_effect=Exception("Connection failed"))):
                await service._record_payment("user-123", "sub_test123", 4900)
            mock_logger.error.assert_called_once()
            self.assertIn("Failed to record payment", mock_logger.error.call_args[0][0])

    async def test_record_payment_failure_logs_error(self):
        """Database error during payment failure recording is logged."""
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True

        with patch.object(self.sync_module, "logger") as mock_logger:
            with patch("src.payments.subscription_sync.db_execute", new=AsyncMock(side_effect=Exception("Connection failed"))):
                await service._record_payment_failure("user-123", "sub_test123", 2)
            mock_logger.error.assert_called_once()
            self.assertIn("Failed to record payment failure", mock_logger.error.call_args[0][0])


class TestLiveSubscriptionState(unittest.IsolatedAsyncioTestCase):
    """Subscription events and checkout apply what Stripe holds now, not the payload."""

    def setUp(self):
        self.sync_module = get_sync_module()
        self.quota = AsyncMock()
        patcher = patch(
            "src.payments.subscription_sync.get_quota_service", return_value=self.quota
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    def _service(self):
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = False
        return service

    async def test_late_active_update_does_not_regrant_a_cancelled_plan(self):
        service = self._service()
        stub_live(service, "canceled", "price_pro")

        with tier_by_price():
            result = await service.sync_webhook_event({
                "event_type": WebhookEventType.SUBSCRIPTION_UPDATED.value,
                "event_id": "evt_old",
                "user_id": "user-123",
                "subscription_id": "sub_test123",
                "status": "active",
                "tier": "pro",
            })

        self.quota.set_user_tier.assert_called_once_with("user-123", SubscriptionTier.FREE)
        self.assertEqual(result["status"], "canceled")

    async def test_late_delete_of_a_live_subscription_keeps_the_plan(self):
        service = self._service()
        stub_live(service, "active", "price_starter")

        with tier_by_price():
            result = await service.sync_webhook_event({
                "event_type": WebhookEventType.SUBSCRIPTION_DELETED.value,
                "user_id": "user-123",
                "subscription_id": "sub_test123",
            })

        self.quota.set_user_tier.assert_called_once_with(
            "user-123", SubscriptionTier.STARTER
        )
        self.assertEqual(result["action"], "tier_updated")

    async def test_created_while_past_due_leaves_the_tier_alone(self):
        service = self._service()
        stub_live(service, "past_due", "price_pro")

        with tier_by_price():
            result = await service.sync_webhook_event({
                "event_type": WebhookEventType.SUBSCRIPTION_CREATED.value,
                "user_id": "user-123",
                "subscription_id": "sub_test123",
            })

        self.quota.set_user_tier.assert_not_called()
        self.assertEqual(result["action"], "grace_period_started")

    async def test_subscription_event_without_an_id_writes_nothing(self):
        service = self._service()
        retrieve = stub_live(service, "active", "price_pro")

        result = await service.sync_webhook_event({
            "event_type": WebhookEventType.SUBSCRIPTION_UPDATED.value,
            "user_id": "user-123",
        })

        self.assertEqual(result, {
            "synced": False,
            "reason": "no_subscription_id",
            "event_type": WebhookEventType.SUBSCRIPTION_UPDATED.value,
        })
        retrieve.assert_not_called()
        self.quota.set_user_tier.assert_not_called()

    async def test_failed_retrieve_writes_nothing_and_releases_the_claim(self):
        for event_type in (
            WebhookEventType.SUBSCRIPTION_CREATED.value,
            WebhookEventType.SUBSCRIPTION_UPDATED.value,
            WebhookEventType.SUBSCRIPTION_DELETED.value,
            WebhookEventType.CHECKOUT_COMPLETED.value,
        ):
            with self.subTest(event_type=event_type):
                service = self._service()
                service._use_db = True
                service._claim_event = AsyncMock(return_value=True)
                service._release_event = AsyncMock()
                service._record_processed_event = AsyncMock()
                service._store_customer_mapping = AsyncMock()
                service._store_subscription_mapping = AsyncMock()
                service._update_subscription_record = AsyncMock()
                service._mark_subscription_cancelled = AsyncMock()
                stripe_service = importlib.import_module(
                    "src.payments.stripe_service"
                ).stripe_service

                with patch.object(
                    stripe_service,
                    "retrieve_subscription",
                    AsyncMock(side_effect=mock_stripe.error.StripeError("down")),
                ), self.assertRaises(self.sync_module.SubscriptionStateUnavailable):
                    await service.sync_webhook_event({
                        "event_type": event_type,
                        "event_id": "evt_1",
                        "user_id": "user-123",
                        "customer_id": "cus_1",
                        "subscription_id": "sub_test123",
                    })

                service._release_event.assert_awaited_once_with("evt_1")
                service._record_processed_event.assert_not_called()
                for write in (
                    self.quota.set_user_tier,
                    service._store_customer_mapping,
                    service._store_subscription_mapping,
                    service._update_subscription_record,
                    service._mark_subscription_cancelled,
                ):
                    write.assert_not_called()

    async def test_checkout_grants_the_plan_only_while_paying(self):
        cases = {
            "active": SubscriptionTier.PRO,
            "trialing": SubscriptionTier.PRO,
            "incomplete": None,
            "past_due": None,
            "canceled": None,
            "unpaid": None,
        }
        for status, granted in cases.items():
            with self.subTest(status=status):
                self.quota.reset_mock()
                service = self._service()
                service._use_db = True
                service._store_customer_mapping = AsyncMock()
                service._store_subscription_mapping = AsyncMock()
                stub_live(service, status, "price_pro")

                with tier_by_price():
                    result = await service._handle_checkout_completed(
                        "user-123",
                        {"customer_id": "cus_1", "subscription_id": "sub_test123"},
                    )

                if granted:
                    self.quota.set_user_tier.assert_called_once_with("user-123", granted)
                    service._store_subscription_mapping.assert_called_once_with(
                        "user-123", "sub_test123", "cus_1", "pro", status
                    )
                    self.assertEqual(result["action"], "tier_activated_from_checkout")
                else:
                    self.quota.set_user_tier.assert_not_called()
                    service._store_subscription_mapping.assert_not_called()
                    self.assertEqual(result["action"], "customer_mapping_stored")
                service._store_customer_mapping.assert_called_once_with("user-123", "cus_1")


class TestEventClaim(unittest.IsolatedAsyncioTestCase):
    """The duplicate check is the insert itself, under the unique event_id."""

    def setUp(self):
        self.sync_module = get_sync_module()

    def _service(self):
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        return service

    async def test_claim_inserts_and_reports_whether_it_won(self):
        service = self._service()
        for row, won in (({"event_id": "evt_1"}, True), (None, False)):
            fetchrow = AsyncMock(return_value=row)
            with patch("src.payments.subscription_sync.db_fetchrow", fetchrow):
                self.assertIs(await service._claim_event("evt_1", "invoice.paid"), won)
            query, *args = fetchrow.await_args.args
            self.assertIn("INSERT INTO stripe_webhook_events", query)
            self.assertIn("ON CONFLICT (event_id) DO NOTHING", query)
            self.assertIn("RETURNING", query)
            self.assertEqual(args, ["evt_1", "invoice.paid"])

    async def test_claim_error_fails_the_webhook_instead_of_processing(self):
        service = self._service()
        service._handle_invoice_paid = AsyncMock()
        with patch(
            "src.payments.subscription_sync.db_fetchrow",
            AsyncMock(side_effect=ConnectionError("db down")),
        ), self.assertRaises(ConnectionError):
            await service.sync_webhook_event({
                "event_type": WebhookEventType.INVOICE_PAID.value,
                "event_id": "evt_1",
                "user_id": "user-123",
            })
        service._handle_invoice_paid.assert_not_called()

    async def test_lost_claim_is_a_duplicate(self):
        service = self._service()
        service._handle_invoice_paid = AsyncMock()
        with patch("src.payments.subscription_sync.db_fetchrow", AsyncMock(return_value=None)):
            result = await service.sync_webhook_event({
                "event_type": WebhookEventType.INVOICE_PAID.value,
                "event_id": "evt_1",
                "user_id": "user-123",
            })
        self.assertEqual(result["reason"], "duplicate_event")
        service._handle_invoice_paid.assert_not_called()

    async def test_release_deletes_the_claim_and_survives_a_db_error(self):
        service = self._service()
        execute = AsyncMock()
        with patch("src.payments.subscription_sync.db_execute", execute):
            await service._release_event("evt_1")
        self.assertEqual(
            execute.await_args.args,
            ("DELETE FROM stripe_webhook_events WHERE event_id = $1", "evt_1"),
        )
        with patch(
            "src.payments.subscription_sync.db_execute",
            AsyncMock(side_effect=ConnectionError("db down")),
        ):
            await service._release_event("evt_1")  # logged, not raised

    async def test_processed_event_fills_in_the_claimed_row(self):
        service = self._service()
        execute = AsyncMock()
        with patch("src.payments.subscription_sync.db_execute", execute):
            await service._record_processed_event(
                "evt_1", "user-123", "cus_1", "sub_1", {"synced": True}
            )
        query, *args = execute.await_args.args
        self.assertIn("UPDATE stripe_webhook_events", query)
        self.assertEqual(args, ["evt_1", "user-123", "cus_1", "sub_1", '{"synced": true}'])

    async def test_without_a_database_every_delivery_is_processed(self):
        service = self._service()
        service._use_db = False
        self.assertTrue(await service._claim_event("evt_1", "invoice.paid"))
        await service._release_event("evt_1")
        await service._record_processed_event("evt_1", None, None, None, {})


class TestTierWriteFailure(unittest.IsolatedAsyncioTestCase):
    """A tier write that fails fails the webhook, so Stripe retries it."""

    def setUp(self):
        self.sync_module = get_sync_module()

    async def test_failed_tier_write_raises_and_releases_the_claim(self):
        from src.types.usage import UserQuota
        from src.usage.quota_service import QuotaService

        quota = QuotaService()
        quota._use_db = True
        now = datetime.utcnow()
        quota._get_user_quota = AsyncMock(return_value=UserQuota(
            user_id="user-123", tier=SubscriptionTier.FREE, period_start=now, period_end=now,
        ))
        service = self.sync_module.SubscriptionSyncService()
        service._use_db = True
        stub_live(service, "active", price_id="price_pro")
        execute = AsyncMock()
        with tier_by_price(), patch.object(
            self.sync_module, "get_quota_service", return_value=quota
        ), patch.object(
            self.sync_module, "db_fetchrow", AsyncMock(return_value={"event_id": "evt_1"})
        ), patch.object(self.sync_module, "db_execute", execute), patch(
            "src.usage.quota_service.db_execute",
            AsyncMock(side_effect=ConnectionError("database down")),
        ):
            with self.assertRaises(ConnectionError):
                await service.sync_webhook_event({
                    "event_type": WebhookEventType.CHECKOUT_COMPLETED.value,
                    "event_id": "evt_1",
                    "user_id": "user-123",
                    "customer_id": "cus_1",
                    "subscription_id": "sub_test123",
                })

        queries = [call.args[0] for call in execute.await_args_list]
        # The subscription was recorded first, so reconciliation can still find it...
        self.assertTrue(any("INSERT INTO stripe_subscriptions" in q for q in queries))
        # ...the claim was released so Stripe's retry is processed, and the event
        # was never recorded as processed.
        self.assertIn("DELETE FROM stripe_webhook_events WHERE event_id = $1", queries)
        self.assertFalse(any("UPDATE stripe_webhook_events" in q for q in queries))


class TestRecordedSubscriptionIds(unittest.IsolatedAsyncioTestCase):
    """The subscriptions checkout asks Stripe about before opening a session."""

    def setUp(self):
        self.sync_module = get_sync_module()

    async def test_without_a_database_nothing_is_recorded(self):
        with patch.object(self.sync_module, "is_database_configured", return_value=False):
            self.assertEqual(await self.sync_module.recorded_subscription_ids("user-1"), ())

    async def test_returns_the_subscriptions_that_have_not_ended(self):
        fetch = AsyncMock(return_value=[{"subscription_id": "sub_2"}, {"subscription_id": "sub_1"}])
        with patch.object(self.sync_module, "is_database_configured", return_value=True), patch.object(
            self.sync_module, "db_fetch", fetch
        ):
            ids = await self.sync_module.recorded_subscription_ids("user-1")
        self.assertEqual(ids, ("sub_2", "sub_1"))
        query, user_id, ended = fetch.await_args.args
        self.assertEqual(user_id, "user-1")
        self.assertEqual(set(ended), {"cancelled", "canceled", "incomplete_expired"})

    async def test_a_database_error_raises(self):
        with patch.object(self.sync_module, "is_database_configured", return_value=True), patch.object(
            self.sync_module, "db_fetch", AsyncMock(side_effect=ConnectionError("db down"))
        ), self.assertRaises(ConnectionError):
            await self.sync_module.recorded_subscription_ids("user-1")


class TestSingletonAndConvenienceFunctions(unittest.IsolatedAsyncioTestCase):
    """Tests for singleton pattern and convenience functions."""

    def setUp(self):
        """Reset singleton before each test."""
        self.sync_module = get_sync_module()

    def test_get_sync_service_returns_singleton(self):
        """get_sync_service returns the same instance on subsequent calls."""
        service1 = self.sync_module.get_sync_service()
        service2 = self.sync_module.get_sync_service()

        self.assertIs(service1, service2)

    @patch("src.payments.subscription_sync.get_quota_service")
    async def test_sync_webhook_event_convenience_function(self, mock_get_quota):
        """sync_webhook_event convenience function delegates to service."""
        mock_quota_service = AsyncMock()
        mock_get_quota.return_value = mock_quota_service

        webhook_result = {
            "event_type": WebhookEventType.SUBSCRIPTION_DELETED.value,
            "user_id": "user-123",
            "subscription_id": "sub_test123",
        }

        service = self.sync_module.get_sync_service()
        service._use_db = False
        stub_live(service, "canceled")
        with tier_by_price():
            result = await self.sync_module.sync_webhook_event(webhook_result)

        self.assertTrue(result["synced"])
        self.assertEqual(result["event_type"], "customer.subscription.deleted")


if __name__ == "__main__":
    unittest.main()
