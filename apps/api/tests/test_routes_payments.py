"""
Route-level tests for payment and subscription endpoints.

These tests exercise API behavior (status codes + payloads) for:
- checkout session creation
- Stripe webhook handling
- customer portal session creation
- subscription status retrieval
- public pricing endpoint
"""

import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

# Set environment before imports
os.environ["DEV_API_KEY"] = "test-key"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["ENVIRONMENT"] = "development"
os.environ["OPENAI_API_KEY"] = "sk-test-mock-key-for-unit-tests-only"

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient

from src.types.organization import OrganizationRole
from src.types.payments import SubscriptionStatus, SubscriptionTier


CHECKOUT_PAYLOAD = {
    "price_id": "price_pro_month",
    "success_url": "https://app.example.com/success",
    "cancel_url": "https://app.example.com/cancel",
}

# The user DEV_API_KEY signs in as (app/auth/api_key.py).
DEV_USER = "dev_user"

PORTAL_PAYLOAD = {
    "return_url": "https://app.example.com/settings/billing"
}


def detail_text(response) -> str:
    """Normalize API error detail into a lowercase string for assertions."""
    detail = response.json().get("detail")
    if isinstance(detail, dict):
        return str(detail.get("error", detail)).lower()
    return str(detail).lower()


class TestPaymentCheckoutRoute(unittest.TestCase):
    """Tests for POST /api/payments/create-checkout-session."""

    def setUp(self):
        from server import app
        self.client = TestClient(app)
        self.client.headers.update({"X-API-Key": "test-key"})

    @patch("app.routes.payments.stripe_service._api_key", None)
    def test_checkout_returns_400_when_stripe_not_configured(self):
        response = self.client.post("/api/payments/create-checkout-session", json=CHECKOUT_PAYLOAD)
        self.assertEqual(response.status_code, 400)
        self.assertIn("not configured", detail_text(response))

    @patch("app.routes.payments.stripe_service._price_ids", {"pro": {"month": "price_pro_month"}})
    @patch("app.routes.payments.stripe_service.is_configured_price_id", return_value=False)
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_checkout_rejects_unconfigured_price_id(self, _mock_price):
        # Server has plans configured, but the client sent an unknown price_id.
        response = self.client.post("/api/payments/create-checkout-session", json=CHECKOUT_PAYLOAD)
        self.assertEqual(response.status_code, 400)
        self.assertIn("invalid price_id", detail_text(response))

    @patch("app.routes.payments.stripe_service._price_ids", {})
    @patch("app.routes.payments.stripe_service.is_configured_price_id", return_value=False)
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_checkout_returns_503_when_no_plans_configured(self, _mock_price):
        # Stripe key is set but no STRIPE_PRICE_ID_* values — operator
        # misconfiguration should surface distinctly, not as "invalid price_id".
        response = self.client.post("/api/payments/create-checkout-session", json=CHECKOUT_PAYLOAD)
        self.assertEqual(response.status_code, 503)
        self.assertIn("not available", detail_text(response))

    @patch("app.routes.payments.stripe_service.get_tier_for_price_id", return_value=SubscriptionTier.FREE)
    @patch("app.routes.payments.stripe_service.is_configured_price_id", return_value=True)
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_checkout_rejects_free_tier_price(self, _mock_price, _mock_tier):
        response = self.client.post("/api/payments/create-checkout-session", json=CHECKOUT_PAYLOAD)
        self.assertEqual(response.status_code, 400)
        self.assertIn("invalid price_id", detail_text(response))

    @patch("app.routes.payments.stripe_service.get_tier_for_price_id", return_value=SubscriptionTier.BUSINESS)
    @patch("app.routes.payments.stripe_service.is_configured_price_id", return_value=True)
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_checkout_rejects_business_when_flag_disabled(self, _mock_price, _mock_tier):
        with patch.dict(os.environ, {"ENABLE_BUSINESS_TIER": "false"}, clear=False):
            response = self.client.post("/api/payments/create-checkout-session", json=CHECKOUT_PAYLOAD)
        self.assertEqual(response.status_code, 400)
        self.assertIn("business tier", detail_text(response))

    @patch("app.routes.payments.stripe_service.get_or_create_customer", new_callable=AsyncMock)
    @patch("app.routes.payments.stripe_service.get_tier_for_price_id", return_value=SubscriptionTier.BUSINESS)
    @patch("app.routes.payments.stripe_service.is_configured_price_id", return_value=True)
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_org_checkout_rejects_business_when_flag_disabled(self, _mock_price, _mock_tier, mock_customer):
        # The org route used to skip the gate the per-user route enforces.
        with patch.dict(os.environ, {"ENABLE_BUSINESS_TIER": "false"}, clear=False):
            response = self.client.post(
                "/api/payments/org/create-checkout-session",
                json={**CHECKOUT_PAYLOAD, "org_id": "org_1", "seat_count": 3},
            )
        self.assertEqual(response.status_code, 400)
        self.assertIn("business tier", detail_text(response))
        mock_customer.assert_not_awaited()

    @patch(
        "app.routes.payments.stripe_service.create_checkout_session",
        new_callable=AsyncMock,
        return_value={"session_id": "cs_test_123", "url": "https://checkout.stripe.test/cs_test_123"},
    )
    @patch("app.routes.payments.stripe_service.get_tier_for_price_id", return_value=SubscriptionTier.PRO)
    @patch("app.routes.payments.stripe_service.is_configured_price_id", return_value=True)
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_checkout_success(self, mock_create, _mock_price, _mock_tier):
        response = self.client.post("/api/payments/create-checkout-session", json=CHECKOUT_PAYLOAD)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["session_id"], "cs_test_123")
        self.assertIn("checkout.stripe.test", data["url"])
        mock_create.assert_called_once()

    @patch(
        "app.routes.payments.stripe_service.create_checkout_session",
        new_callable=AsyncMock,
        side_effect=ValueError("invalid Stripe configuration"),
    )
    @patch("app.routes.payments.stripe_service.get_tier_for_price_id", return_value=SubscriptionTier.PRO)
    @patch("app.routes.payments.stripe_service.is_configured_price_id", return_value=True)
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_checkout_value_error_maps_to_400(self, _mock_create, _mock_price, _mock_tier):
        response = self.client.post("/api/payments/create-checkout-session", json=CHECKOUT_PAYLOAD)
        self.assertEqual(response.status_code, 400)
        self.assertIn("configuration", detail_text(response))

    @patch(
        "app.routes.payments.stripe_service.create_checkout_session",
        new_callable=AsyncMock,
        side_effect=RuntimeError("boom"),
    )
    @patch("app.routes.payments.stripe_service.get_tier_for_price_id", return_value=SubscriptionTier.PRO)
    @patch("app.routes.payments.stripe_service.is_configured_price_id", return_value=True)
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_checkout_unexpected_error_maps_to_500(self, _mock_create, _mock_price, _mock_tier):
        response = self.client.post("/api/payments/create-checkout-session", json=CHECKOUT_PAYLOAD)
        self.assertEqual(response.status_code, 500)
        self.assertIn("error occurred", detail_text(response))


@patch("app.routes.payments.stripe_service.get_tier_for_price_id", return_value=SubscriptionTier.PRO)
@patch("app.routes.payments.stripe_service.is_configured_price_id", return_value=True)
@patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
class TestCheckoutWhenAlreadySubscribed(unittest.TestCase):
    """A second checkout would start a second subscription billing alongside the first."""

    def setUp(self):
        from server import app
        self.client = TestClient(app)
        self.client.headers.update({"X-API-Key": "test-key"})

    def test_already_subscribed_is_409_with_its_code(self, *_):
        # The class the route catches: other tests re-import src.types.payments.
        AlreadySubscribed = _payments_route().AlreadySubscribed

        with patch(
            "app.routes.payments.recorded_subscription_ids",
            new_callable=AsyncMock,
            return_value=("sub_recorded",),
        ), patch(
            "app.routes.payments.stripe_service.create_checkout_session",
            new_callable=AsyncMock,
            side_effect=AlreadySubscribed("sub_recorded"),
        ) as create:
            response = self.client.post("/api/payments/create-checkout-session", json=CHECKOUT_PAYLOAD)

        self.assertEqual(response.status_code, 409)
        body = response.json()
        self.assertEqual(body["error_code"], "ALREADY_SUBSCRIBED")
        self.assertIn("billing portal", body["error"])
        self.assertFalse(body["success"])
        # The recorded subscriptions are handed to the service to check with Stripe.
        self.assertEqual(create.await_args.kwargs["known_subscription_ids"], ("sub_recorded",))

    def test_unreadable_subscription_records_fail_before_stripe(self, *_):
        with patch(
            "app.routes.payments.recorded_subscription_ids",
            new_callable=AsyncMock,
            side_effect=ConnectionError("database down"),
        ), patch(
            "app.routes.payments.stripe_service.create_checkout_session",
            new_callable=AsyncMock,
        ) as create:
            response = self.client.post("/api/payments/create-checkout-session", json=CHECKOUT_PAYLOAD)

        self.assertEqual(response.status_code, 500)
        create.assert_not_awaited()


def _payments_route():
    """The route module as the app imported it (other tests reload Stripe modules)."""
    import importlib

    return importlib.import_module("app.routes.payments")


def _org_service(role=None, error=None):
    service = AsyncMock()
    service.get_member_role = AsyncMock(return_value=role, side_effect=error)
    return patch("app.routes.payments.get_organization_service", return_value=service)


class _LaggingStripe:
    """
    Stripe as checkout sees it, with a Customer.search that lags.

    Stripe documents search as eventually consistent: a customer created moments
    ago may not be returned for up to a minute. Here search returns only the
    customers in `searchable`, so a new customer is never found by search.
    """

    def __init__(self, error_cls):
        self._error_cls = error_cls
        self.customers: dict[str, dict] = {}  # id -> create kwargs
        self.searchable: list[str] = []
        self.subscriptions: list[tuple[str, str, str]] = []  # (id, customer, status)
        self.session_customers: list[str] = []
        self.api_key = None
        self.Customer = SimpleNamespace(
            search=self._search, create=self._create, retrieve=self._retrieve
        )
        self.Subscription = SimpleNamespace(list=self._list_subscriptions)
        self.checkout = SimpleNamespace(Session=SimpleNamespace(create=self._create_session))

    def _search(self, query):
        return SimpleNamespace(data=[SimpleNamespace(id=c) for c in self.searchable])

    def _create(self, **kwargs):
        customer_id = f"cus_test_{len(self.customers) + 1}"
        self.customers[customer_id] = kwargs
        return SimpleNamespace(id=customer_id)

    def _retrieve(self, customer_id):
        if customer_id not in self.customers:
            error = self._error_cls(f"No such customer: '{customer_id}'")
            error.code = "resource_missing"
            raise error
        return SimpleNamespace(id=customer_id, deleted=False)

    def _list_subscriptions(self, customer, status, limit):
        return SimpleNamespace(data=[
            SimpleNamespace(id=sid, status=state)
            for sid, owner, state in self.subscriptions
            if owner == customer
        ])

    def _create_session(self, **kwargs):
        self.session_customers.append(kwargs["customer"])
        n = len(self.session_customers)
        return SimpleNamespace(id=f"cs_test_{n}", url=f"https://checkout.stripe.com/c/pay/cs_test_{n}")


class _CustomerTable:
    """The stripe_customers table behind src.db, as an asyncpg pool would serve it."""

    def __init__(self, rows=None):
        self.rows: dict[str, str] = dict(rows or {})  # user_id -> customer_id

    def acquire(self):
        return self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def fetchrow(self, query, *args):
        if "stripe_customers" in query and "user_id = $1" in query and args[0] in self.rows:
            return {"customer_id": self.rows[args[0]]}
        return None

    async def fetch(self, query, *args):
        return []

    async def execute(self, query, *args):
        if "INSERT INTO stripe_customers" in query:
            self.rows[args[0]] = args[1]


@patch("app.routes.payments.stripe_service.get_tier_for_price_id", return_value=SubscriptionTier.PRO)
@patch("app.routes.payments.stripe_service.is_configured_price_id", return_value=True)
@patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
class TestCheckoutReusesTheCustomer(unittest.TestCase):
    """
    A user's second checkout uses the Stripe customer their first one made.

    The purchase test caught this: two checkouts 17 seconds apart made two
    customers, because the app found the customer only through Stripe's search.
    The already-subscribed check reads one customer's subscriptions, so a
    second customer let one person pay for two subscriptions.
    """

    def setUp(self):
        from server import app

        self.client = TestClient(app)
        self.client.headers.update({"X-API-Key": "test-key"})
        # The globals the route's service runs with: other tests reload or
        # re-import the service module, so sys.modules may hold another copy.
        service_globals = type(_payments_route().stripe_service).get_or_create_customer.__globals__
        self.stripe = _LaggingStripe(service_globals["StripeError"])
        self.table = _CustomerTable()
        for patcher in (
            patch.dict(service_globals, {"stripe": self.stripe}),
            patch.object(service_globals["db"], "get_pool", AsyncMock(side_effect=lambda: self.table)),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def _checkout(self):
        return self.client.post("/api/payments/create-checkout-session", json=CHECKOUT_PAYLOAD)

    def test_second_checkout_uses_the_customer_the_first_made(self, *_):
        self.assertEqual(self._checkout().status_code, 200)
        self.assertEqual(self._checkout().status_code, 200)

        self.assertEqual(len(self.stripe.customers), 1, "one user, one Stripe customer")
        first, second = self.stripe.session_customers
        self.assertEqual(first, second)

    def test_paying_first_checkout_blocks_a_second_before_its_webhook(self, *_):
        self.assertEqual(self._checkout().status_code, 200)
        # The user pays; no webhook has been recorded yet, and search still lags.
        self.stripe.subscriptions.append(("sub_paid", self.stripe.session_customers[0], "active"))

        response = self._checkout()

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["error_code"], "ALREADY_SUBSCRIBED")
        self.assertEqual(len(self.stripe.session_customers), 1)

    def test_new_customer_is_stored_and_created_idempotently(self, *_):
        self.assertEqual(self._checkout().status_code, 200)

        ((customer_id, kwargs),) = self.stripe.customers.items()
        self.assertEqual(self.table.rows, {DEV_USER: customer_id})
        self.assertIn(DEV_USER, kwargs["idempotency_key"])

    def test_customer_found_by_search_is_stored_and_used(self, *_):
        self.stripe.customers["cus_earlier"] = {}
        self.stripe.searchable.append("cus_earlier")

        self.assertEqual(self._checkout().status_code, 200)

        self.assertEqual(self.stripe.session_customers, ["cus_earlier"])
        self.assertEqual(list(self.table.rows.values()), ["cus_earlier"])

    def test_stored_customer_stripe_does_not_know_is_replaced(self, *_):
        # Say, a test-mode customer id left in the table when the live key is in use.
        self.table.rows = {DEV_USER: "cus_gone"}

        self.assertEqual(self._checkout().status_code, 200)

        (customer_id,) = self.stripe.customers
        self.assertEqual(self.stripe.session_customers, [customer_id])
        self.assertEqual(self.table.rows, {DEV_USER: customer_id})


@patch("app.routes.payments.stripe_service.get_tier_for_price_id", return_value=SubscriptionTier.PRO)
@patch("app.routes.payments.stripe_service.is_configured_price_id", return_value=True)
@patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
class TestOrgCheckoutMembership(unittest.TestCase):
    """Only an owner or admin of the organization may buy a plan for it."""

    def setUp(self):
        from server import app
        self.client = TestClient(app)
        self.client.headers.update({"X-API-Key": "test-key"})

    def _post(self):
        return self.client.post(
            "/api/payments/org/create-checkout-session",
            json={**CHECKOUT_PAYLOAD, "org_id": "org_1", "seat_count": 3},
        )

    def test_owner_and_admin_reach_stripe(self, *_):
        for role in (OrganizationRole.OWNER, OrganizationRole.ADMIN):
            with self.subTest(role=role), _org_service(role) as org, patch(
                "app.routes.payments.stripe_service.get_or_create_customer",
                new_callable=AsyncMock,
                return_value="cus_1",
            ), patch.object(_payments_route(), "stripe") as stripe_sdk:
                create = stripe_sdk.checkout.Session.create
                create.return_value.id = "cs_org"
                create.return_value.url = "https://checkout.stripe.test/cs_org"
                response = self._post()

            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["session_id"], "cs_org")
            org.return_value.get_member_role.assert_awaited_once_with("org_1", "dev_user")
            kwargs = create.call_args.kwargs
            self.assertEqual(kwargs["metadata"]["org_id"], "org_1")
            self.assertEqual(kwargs["line_items"][0]["quantity"], 3)

    def test_plain_members_and_outsiders_are_403_before_stripe(self, *_):
        for role in (OrganizationRole.EDITOR, OrganizationRole.VIEWER, None):
            with self.subTest(role=role), _org_service(role), patch(
                "app.routes.payments.stripe_service.get_or_create_customer",
                new_callable=AsyncMock,
            ) as customer, patch.object(_payments_route(), "stripe") as stripe_sdk:
                response = self._post()

            self.assertEqual(response.status_code, 403)
            self.assertIn("owner or admin", detail_text(response))
            customer.assert_not_awaited()
            stripe_sdk.checkout.Session.create.assert_not_called()

    def test_unreadable_membership_is_503_before_stripe(self, *_):
        with _org_service(error=RuntimeError("OrganizationService not initialized")), patch(
            "app.routes.payments.stripe_service.get_or_create_customer",
            new_callable=AsyncMock,
        ) as customer:
            response = self._post()

        self.assertEqual(response.status_code, 503)
        customer.assert_not_awaited()

    def test_stripe_failure_after_membership_is_500(self, *_):
        with _org_service(OrganizationRole.OWNER), patch(
            "app.routes.payments.stripe_service.get_or_create_customer",
            new_callable=AsyncMock,
            side_effect=RuntimeError("stripe down"),
        ):
            response = self._post()

        self.assertEqual(response.status_code, 500)


class TestPaymentWebhookRoute(unittest.TestCase):
    """Tests for POST /api/payments/webhook."""

    def setUp(self):
        from server import app
        self.client = TestClient(app)

    def test_webhook_rejects_missing_signature_header(self):
        response = self.client.post("/api/payments/webhook", json={"x": 1})
        self.assertEqual(response.status_code, 400)
        self.assertIn("stripe-signature", detail_text(response))

    @patch("app.routes.payments.sync_webhook_event", new_callable=AsyncMock, return_value={"synced": True, "action": "upsert", "user_id": "user_12345678"})
    @patch(
        "app.routes.payments.stripe_service.handle_webhook",
        return_value={"event_type": "invoice.paid", "event_id": "evt_1", "user_id": "user_12345678"},
    )
    def test_webhook_success_when_synced(self, _mock_handle, _mock_sync):
        response = self.client.post(
            "/api/payments/webhook",
            content=b'{"id":"evt_1"}',
            headers={
                "Stripe-Signature": "t=1,v1=sig",
                "Content-Type": "application/json",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["success"])
        self.assertIn("invoice.paid", response.json()["message"])

    @patch("app.routes.payments.sync_webhook_event", new_callable=AsyncMock, return_value={"synced": False, "reason": "not-relevant"})
    @patch(
        "app.routes.payments.stripe_service.handle_webhook",
        return_value={"event_type": "customer.subscription.updated", "event_id": "evt_2"},
    )
    def test_webhook_success_when_not_synced(self, _mock_handle, _mock_sync):
        response = self.client.post(
            "/api/payments/webhook",
            content=b'{"id":"evt_2"}',
            headers={
                "Stripe-Signature": "t=1,v1=sig",
                "Content-Type": "application/json",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("customer.subscription.updated", response.json()["message"])

    @patch(
        "app.routes.payments.stripe_service.handle_webhook",
        side_effect=ValueError("Invalid webhook signature"),
    )
    def test_webhook_value_error_maps_to_400(self, _mock_handle):
        response = self.client.post(
            "/api/payments/webhook",
            content=b'{"id":"evt_bad"}',
            headers={
                "Stripe-Signature": "t=1,v1=bad",
                "Content-Type": "application/json",
            },
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("invalid webhook signature", detail_text(response))

    @patch("app.routes.payments.sync_webhook_event", new_callable=AsyncMock, side_effect=RuntimeError("db down"))
    @patch(
        "app.routes.payments.stripe_service.handle_webhook",
        return_value={"event_type": "invoice.payment_failed", "event_id": "evt_3"},
    )
    def test_webhook_unexpected_error_maps_to_500(self, _mock_handle, _mock_sync):
        response = self.client.post(
            "/api/payments/webhook",
            content=b'{"id":"evt_3"}',
            headers={
                "Stripe-Signature": "t=1,v1=sig",
                "Content-Type": "application/json",
            },
        )
        self.assertEqual(response.status_code, 500)
        self.assertIn("failed to process webhook", detail_text(response))

    @patch("app.routes.payments.stripe_service.handle_webhook")
    def test_webhook_unavailable_subscription_state_is_503_for_retry(self, mock_handle):
        # The class the route catches: sync tests re-import the sync module.
        SubscriptionStateUnavailable = _payments_route().SubscriptionStateUnavailable

        mock_handle.return_value = {
            "event_type": "customer.subscription.updated",
            "event_id": "evt_4",
        }
        with patch(
            "app.routes.payments.sync_webhook_event",
            new_callable=AsyncMock,
            side_effect=SubscriptionStateUnavailable("sub_1"),
        ):
            response = self.client.post(
                "/api/payments/webhook",
                content=b'{"id":"evt_4"}',
                headers={
                    "Stripe-Signature": "t=1,v1=sig",
                    "Content-Type": "application/json",
                },
            )
        self.assertEqual(response.status_code, 503)
        self.assertIn("retry", detail_text(response))


class TestPaymentPortalRoute(unittest.TestCase):
    """Tests for POST /api/payments/create-portal-session."""

    def setUp(self):
        from server import app
        self.client = TestClient(app)
        self.client.headers.update({"X-API-Key": "test-key"})

    @patch("app.routes.payments.stripe_service._api_key", None)
    def test_portal_returns_400_when_stripe_not_configured(self):
        response = self.client.post("/api/payments/create-portal-session", json=PORTAL_PAYLOAD)
        self.assertEqual(response.status_code, 400)
        self.assertIn("not configured", detail_text(response))

    @patch("app.routes.payments.stripe_service.get_customer_id_for_user", new_callable=AsyncMock, return_value=None)
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_portal_requires_existing_customer(self, _mock_customer):
        response = self.client.post("/api/payments/create-portal-session", json=PORTAL_PAYLOAD)
        self.assertEqual(response.status_code, 400)
        self.assertIn("subscribe first", detail_text(response))

    @patch("app.routes.payments.stripe_service.create_customer_portal_session", new_callable=AsyncMock, return_value="https://billing.stripe.test/portal")
    @patch("app.routes.payments.stripe_service.get_customer_id_for_user", new_callable=AsyncMock, return_value="cus_123")
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_portal_success(self, _mock_customer, _mock_portal):
        response = self.client.post("/api/payments/create-portal-session", json=PORTAL_PAYLOAD)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["success"])
        self.assertIn("billing.stripe.test", response.json()["url"])

    @patch("app.routes.payments.stripe_service.get_customer_id_for_user", new_callable=AsyncMock, side_effect=ValueError("bad setup"))
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_portal_value_error_maps_to_400(self, _mock_customer):
        response = self.client.post("/api/payments/create-portal-session", json=PORTAL_PAYLOAD)
        self.assertEqual(response.status_code, 400)

    @patch("app.routes.payments.stripe_service.get_customer_id_for_user", new_callable=AsyncMock, side_effect=RuntimeError("boom"))
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_portal_unexpected_error_maps_to_500(self, _mock_customer):
        response = self.client.post("/api/payments/create-portal-session", json=PORTAL_PAYLOAD)
        self.assertEqual(response.status_code, 500)
        self.assertIn("error occurred", detail_text(response))


class TestPaymentStatusAndPricingRoutes(unittest.TestCase):
    """Tests for GET /api/payments/subscription-status and /pricing."""

    def setUp(self):
        from server import app
        self.client = TestClient(app)
        self.client.headers.update({"X-API-Key": "test-key"})

    @patch("app.routes.payments.stripe_service._api_key", None)
    def test_subscription_status_returns_free_when_unconfigured(self):
        response = self.client.get("/api/payments/subscription-status")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertFalse(data["has_subscription"])
        self.assertEqual(data["tier"], "free")

    @patch("app.routes.payments.stripe_service.get_customer_id_for_user", new_callable=AsyncMock, return_value=None)
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_subscription_status_returns_free_without_customer(self, _mock_customer):
        response = self.client.get("/api/payments/subscription-status")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["tier"], "free")

    @patch(
        "app.routes.payments.stripe_service.get_subscription_status",
        new_callable=AsyncMock,
        return_value=SubscriptionStatus(
            has_subscription=True,
            tier=SubscriptionTier.PRO,
            status="active",
            customer_id="cus_123",
            generations_limit=200,
        ),
    )
    @patch("app.routes.payments.stripe_service.get_customer_id_for_user", new_callable=AsyncMock, return_value="cus_123")
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_subscription_status_returns_active_subscription(self, _mock_customer, _mock_status):
        response = self.client.get("/api/payments/subscription-status")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["has_subscription"])
        self.assertEqual(data["tier"], "pro")

    @patch("app.routes.payments.stripe_service.get_customer_id_for_user", new_callable=AsyncMock, side_effect=RuntimeError("db down"))
    @patch("app.routes.payments.stripe_service._api_key", "sk_test_123")
    def test_subscription_status_unexpected_error_maps_to_500(self, _mock_customer):
        response = self.client.get("/api/payments/subscription-status")
        self.assertEqual(response.status_code, 500)
        self.assertIn("failed to retrieve subscription status", detail_text(response))

    @patch("app.routes.payments.stripe_service.get_price_ids_for_tier")
    def test_pricing_hides_business_price_ids_when_flag_disabled(self, mock_price_ids):
        mock_price_ids.return_value = {"month": "price_m", "year": "price_y"}
        with patch.dict(os.environ, {"ENABLE_BUSINESS_TIER": "false"}, clear=False):
            response = self.client.get("/api/payments/pricing")
        self.assertEqual(response.status_code, 200)
        tiers = response.json()["tiers"]
        business = next(t for t in tiers if t["id"] == "business")
        self.assertNotIn("stripe_price_id_monthly", business)
        self.assertNotIn("stripe_price_id_yearly", business)

    @patch("app.routes.payments.stripe_service.get_price_ids_for_tier")
    def test_pricing_includes_business_price_ids_when_enabled(self, mock_price_ids):
        mock_price_ids.return_value = {"month": "price_m", "year": "price_y"}
        with patch.dict(os.environ, {"ENABLE_BUSINESS_TIER": "true"}, clear=False):
            response = self.client.get("/api/payments/pricing")
        self.assertEqual(response.status_code, 200)
        tiers = response.json()["tiers"]
        business = next(t for t in tiers if t["id"] == "business")
        self.assertEqual(business.get("stripe_price_id_monthly"), "price_m")
        self.assertEqual(business.get("stripe_price_id_yearly"), "price_y")

    @patch("app.routes.payments.get_settings")
    def test_pricing_omits_research_mode_without_research_api(self, mock_settings):
        mock_settings.return_value.has_research_api = False
        response = self.client.get("/api/payments/pricing")
        self.assertEqual(response.status_code, 200)
        features = [f for tier in response.json()["tiers"] for f in tier["features"]]
        self.assertNotIn("Research mode", features)

    @patch("app.routes.payments.get_settings")
    def test_pricing_lists_research_mode_with_research_api(self, mock_settings):
        mock_settings.return_value.has_research_api = True
        response = self.client.get("/api/payments/pricing")
        self.assertEqual(response.status_code, 200)
        starter = next(t for t in response.json()["tiers"] if t["id"] == "starter")
        self.assertIn("Research mode", starter["features"])

    @patch("app.routes.payments.get_tier_config", side_effect=RuntimeError("config unavailable"))
    @patch("app.routes.payments.stripe_service.get_price_ids_for_tier", return_value={"month": None, "year": None})
    def test_pricing_falls_back_when_usage_tier_lookup_fails(self, _mock_price_ids, _mock_tier):
        response = self.client.get("/api/payments/pricing")
        self.assertEqual(response.status_code, 200)
        tiers = response.json()["tiers"]
        self.assertTrue(all("daily_limit" not in tier for tier in tiers))
