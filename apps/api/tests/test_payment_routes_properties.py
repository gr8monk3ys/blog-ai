"""
Property-based tests for the payment routes' input handling.

Checkout and portal requests carry URLs that Stripe sends the customer to, and
the webhook endpoint takes raw bytes from the internet. Bad input must be
refused at the boundary (422 for a body, 400 for a webhook) without reaching
Stripe or changing any subscription state.
"""

import importlib
import string
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from hypothesis import HealthCheck, assume, given, settings, strategies as st
from pydantic import ValidationError

from src.types.organization import OrganizationRole
from src.types.payments import (
    MAX_REDIRECT_URL_LENGTH,
    CheckoutSessionRequest,
    PortalSessionRequest,
    SubscriptionTier,
)

_client = None


def client() -> TestClient:
    """One app client for every example (building the app per example is slow)."""
    global _client
    if _client is None:
        from server import app

        _client = TestClient(app)
        _client.headers.update({"X-API-Key": "test-key"})
    return _client


hosts = st.from_regex(r"[a-z][a-z0-9-]{0,20}(\.[a-z]{2,6}){1,2}", fullmatch=True) | st.just(
    "localhost:3000"
)
paths = st.text(alphabet=string.ascii_letters + string.digits + "/-_.~%{}", max_size=60)
queries = st.text(alphabet=string.ascii_letters + string.digits + "=&-_", max_size=40)


@st.composite
def redirect_urls(draw):
    scheme = draw(st.sampled_from(["http", "https"]))
    query = draw(queries)
    url = f"{scheme}://{draw(hosts)}/{draw(paths)}" + (f"?{query}" if query else "")
    assume(len(url) <= MAX_REDIRECT_URL_LENGTH)
    return url


non_http_urls = st.text(max_size=80).filter(
    lambda s: not s.lower().startswith(("http://", "https://"))
) | st.sampled_from(
    [
        "javascript:alert(1)",
        "data:text/html,<script>alert(1)</script>",
        "//evil.example/path",
        "ftp://files.example.com/",
        "https:/missing-slash.example",
        "https://",
        " https://leading-space.example/",
        "",
    ]
)


# ---------------------------------------------------------------------------
# Request models
# ---------------------------------------------------------------------------


@given(success=redirect_urls(), cancel=redirect_urls(), ret=redirect_urls())
def test_absolute_http_urls_are_accepted_unchanged(success, cancel, ret):
    checkout = CheckoutSessionRequest(price_id="price_x", success_url=success, cancel_url=cancel)
    assert (checkout.success_url, checkout.cancel_url) == (success, cancel)
    assert PortalSessionRequest(return_url=ret).return_url == ret


@given(bad=non_http_urls, good=redirect_urls(), field=st.sampled_from(["success_url", "cancel_url"]))
def test_checkout_refuses_any_url_that_is_not_absolute_http(bad, good, field):
    body = {"price_id": "price_x", "success_url": good, "cancel_url": good, field: bad}
    with pytest.raises(ValidationError):
        CheckoutSessionRequest(**body)


@given(bad=non_http_urls)
def test_portal_refuses_any_url_that_is_not_absolute_http(bad):
    with pytest.raises(ValidationError):
        PortalSessionRequest(return_url=bad)


@given(
    good=redirect_urls(),
    junk=st.sampled_from([" ", "\t", "\n", "\r", "\x00", "\x0b", "\x7f", "\u00a0", "\u2028"]),
    at=st.integers(min_value=0),
)
def test_urls_with_whitespace_or_control_characters_are_refused(good, junk, at):
    cut = 8 + at % (len(good) - 7)  # after the scheme, so only the junk is wrong
    with pytest.raises(ValidationError):
        PortalSessionRequest(return_url=good[:cut] + junk + good[cut:])


@given(good=redirect_urls(), extra=st.integers(min_value=1, max_value=500))
def test_overlong_urls_are_refused(good, extra):
    url = good + "a" * (MAX_REDIRECT_URL_LENGTH - len(good) + extra)
    with pytest.raises(ValidationError):
        PortalSessionRequest(return_url=url)


# ---------------------------------------------------------------------------
# Checkout route: whatever the body, Stripe is reached only with a valid one
# ---------------------------------------------------------------------------

json_values = st.recursive(
    st.none() | st.booleans() | st.integers() | st.text(max_size=20),
    lambda inner: st.lists(inner, max_size=3) | st.dictionaries(st.text(max_size=8), inner, max_size=3),
    max_leaves=6,
)
field_values = json_values | redirect_urls() | non_http_urls
checkout_bodies = st.fixed_dictionaries(
    {},
    optional={
        "price_id": st.text(max_size=300) | json_values,
        "success_url": field_values,
        "cancel_url": field_values,
    },
)


def _is_valid_checkout(body) -> bool:
    try:
        CheckoutSessionRequest.model_validate(body)
    except ValidationError:
        return False
    return True


@settings(max_examples=60, deadline=None, suppress_health_check=[HealthCheck.too_slow])
@given(body=checkout_bodies | json_values)
def test_checkout_route_only_reaches_stripe_with_a_valid_body(body):
    create = AsyncMock(return_value={"session_id": "cs_test", "url": "https://checkout.stripe.test/cs"})
    with patch("app.routes.payments.stripe_service._api_key", "sk_test_123"), patch(
        "app.routes.payments.stripe_service.is_configured_price_id", return_value=True
    ), patch(
        "app.routes.payments.stripe_service.get_tier_for_price_id", return_value=SubscriptionTier.PRO
    ), patch("app.routes.payments.stripe_service.create_checkout_session", create):
        response = client().post("/api/payments/create-checkout-session", json=body)

    if _is_valid_checkout(body):
        assert response.status_code == 200
        create.assert_awaited_once()
        assert create.await_args.kwargs["success_url"] == body["success_url"]
        assert create.await_args.kwargs["cancel_url"] == body["cancel_url"]
    else:
        assert response.status_code == 422
        create.assert_not_awaited()


@settings(max_examples=40, deadline=None, suppress_health_check=[HealthCheck.too_slow])
@given(bad=non_http_urls)
def test_portal_route_refuses_bad_return_urls_before_stripe(bad):
    portal = AsyncMock(return_value="https://billing.stripe.test/portal")
    with patch("app.routes.payments.stripe_service._api_key", "sk_test_123"), patch(
        "app.routes.payments.stripe_service.get_customer_id_for_user",
        new_callable=AsyncMock,
        return_value="cus_1",
    ), patch("app.routes.payments.stripe_service.create_customer_portal_session", portal):
        response = client().post("/api/payments/create-portal-session", json={"return_url": bad})

    assert response.status_code == 422
    portal.assert_not_awaited()


@settings(max_examples=40, deadline=None, suppress_health_check=[HealthCheck.too_slow])
@given(
    org_id=st.just("") | st.text(min_size=256, max_size=300),
    seats=st.integers(min_value=-5, max_value=200),
)
def test_org_checkout_refuses_bad_org_ids_and_seat_counts(org_id, seats):
    with patch("app.routes.payments.stripe_service._api_key", "sk_test_123"), patch(
        "app.routes.payments.stripe_service.is_configured_price_id", return_value=True
    ), patch(
        "app.routes.payments.stripe_service.get_or_create_customer", new_callable=AsyncMock
    ) as customer:
        response = client().post(
            "/api/payments/org/create-checkout-session",
            json={
                "price_id": "price_x",
                "success_url": "https://app.example.com/ok",
                "cancel_url": "https://app.example.com/no",
                "org_id": org_id,
                "seat_count": seats,
            },
        )

    assert response.status_code == 422
    customer.assert_not_awaited()


def _payments_route():
    """The route module as the app imported it (other tests reload Stripe modules)."""
    return importlib.import_module("app.routes.payments")


org_ids = st.text(
    alphabet=st.characters(blacklist_categories=("Cs",)), min_size=1, max_size=255
)
roles = st.sampled_from([None, *OrganizationRole])


@settings(max_examples=60, deadline=None, suppress_health_check=[HealthCheck.too_slow])
@given(org_id=org_ids, role=roles, seats=st.integers(min_value=1, max_value=100))
def test_only_an_owner_or_admin_reaches_stripe_for_an_org(org_id, role, seats):
    """A non-member or plain member never starts a checkout billed to the org."""
    org_service = MagicMock()
    org_service.get_member_role = AsyncMock(return_value=role)
    with patch("app.routes.payments.stripe_service._api_key", "sk_test_123"), patch(
        "app.routes.payments.stripe_service.is_configured_price_id", return_value=True
    ), patch(
        "app.routes.payments.stripe_service.get_tier_for_price_id",
        return_value=SubscriptionTier.PRO,
    ), patch(
        "app.routes.payments.get_organization_service", return_value=org_service
    ), patch(
        "app.routes.payments.stripe_service.get_or_create_customer",
        new_callable=AsyncMock,
        return_value="cus_1",
    ) as customer, patch.object(_payments_route(), "stripe") as stripe_sdk:
        create = stripe_sdk.checkout.Session.create
        create.return_value.id = "cs_1"
        create.return_value.url = "https://checkout.stripe.test/cs_1"
        response = client().post(
            "/api/payments/org/create-checkout-session",
            json={
                "price_id": "price_x",
                "success_url": "https://app.example.com/ok",
                "cancel_url": "https://app.example.com/no",
                "org_id": org_id,
                "seat_count": seats,
            },
        )

    org_service.get_member_role.assert_awaited_once_with(org_id, "dev_user")
    if role in (OrganizationRole.OWNER, OrganizationRole.ADMIN):
        assert response.status_code == 200
        assert create.call_args.kwargs["metadata"]["org_id"] == org_id
    else:
        assert response.status_code == 403
        customer.assert_not_awaited()
        create.assert_not_called()


# ---------------------------------------------------------------------------
# Checkout route: a user already paying never reaches Stripe checkout
# ---------------------------------------------------------------------------

STRIPE_STATUSES = [
    "active",
    "trialing",
    "past_due",
    "incomplete",
    "incomplete_expired",
    "canceled",
    "unpaid",
    "paused",
]
PAID = {"active", "trialing"}
MISSING, DOWN = "<missing>", "<stripe down>"


class _StripeError(Exception):
    def __init__(self, code=None):
        super().__init__(code or "stripe error")
        self.code = code


class FakeStripe:
    """The Stripe SDK calls checkout makes: customer search, subscriptions, session."""

    def __init__(self, customer_subs, live):
        self.customer_subs = customer_subs  # [(id, status)] on the user's customer
        self.live = live  # subscription id -> status, MISSING or DOWN
        self.sessions = []
        self.Customer = SimpleNamespace(
            search=lambda **kw: SimpleNamespace(data=[SimpleNamespace(id="cus_1")])
        )
        self.Subscription = SimpleNamespace(list=self._list, retrieve=self._retrieve)
        self.checkout = SimpleNamespace(Session=SimpleNamespace(create=self._create))

    def _list(self, customer, status, limit):
        assert (customer, status) == ("cus_1", "all")
        return SimpleNamespace(
            data=[SimpleNamespace(id=i, status=st_) for i, st_ in self.customer_subs]
        )

    def _retrieve(self, subscription_id):
        state = self.live[subscription_id]
        if state == MISSING:
            raise _StripeError("resource_missing")
        if state == DOWN:
            raise _StripeError()
        return {"id": subscription_id, "status": state, "items": {"data": []}}

    def _create(self, **kwargs):
        self.sessions.append(kwargs)
        return SimpleNamespace(id="cs_1", url="https://checkout.stripe.test/cs_1")


@st.composite
def billing_states(draw):
    """The user's customer subscriptions and recorded ones, in any live state."""
    ids = [f"sub_{i}" for i in range(6)]
    on_customer = draw(st.lists(st.sampled_from(ids), unique=True, max_size=3))
    customer_subs = [(i, draw(st.sampled_from(STRIPE_STATUSES))) for i in on_customer]
    recorded = draw(st.lists(st.sampled_from(ids), unique=True, max_size=4))
    live = {
        i: draw(st.sampled_from(STRIPE_STATUSES + [MISSING, DOWN]))
        for i in recorded
        if i not in on_customer
    }
    return customer_subs, recorded, live


def _expected_checkout(customer_subs, recorded, live):
    """409 if Stripe holds a paying subscription, 500 if it could not be asked, else 200."""
    if any(status in PAID for _, status in customer_subs):
        return 409
    for subscription_id in recorded:
        state = live.get(subscription_id)
        if state == DOWN:
            return 500
        if state in PAID:
            return 409
    return 200


@settings(max_examples=80, deadline=None, suppress_health_check=[HealthCheck.too_slow])
@given(state=billing_states())
def test_a_user_already_paying_never_reaches_stripe_checkout(state):
    customer_subs, recorded, live = state
    fake = FakeStripe(customer_subs, live)
    route = _payments_route()
    # The globals the route's service instance runs with: other tests re-import
    # the Stripe modules, so sys.modules may hold a newer copy.
    service_globals = type(route.stripe_service).create_checkout_session.__globals__
    with patch.object(route.stripe_service, "_api_key", "sk_test_123"), patch.object(
        route.stripe_service, "is_configured_price_id", return_value=True
    ), patch.object(
        route.stripe_service, "get_tier_for_price_id", return_value=SubscriptionTier.PRO
    ), patch.object(
        route, "recorded_subscription_ids", AsyncMock(return_value=tuple(recorded))
    ), patch.dict(
        service_globals,
        {"stripe": fake, "StripeError": _StripeError, "AlreadySubscribed": route.AlreadySubscribed},
    ):
        response = client().post(
            "/api/payments/create-checkout-session",
            json={
                "price_id": "price_x",
                "success_url": "https://app.example.com/ok",
                "cancel_url": "https://app.example.com/no",
            },
        )

    paying = any(s in PAID for _, s in customer_subs) or any(
        live.get(i) in PAID for i in recorded
    )
    if fake.sessions:
        assert not paying  # the property: nobody paying is sent to checkout
    assert response.status_code == _expected_checkout(customer_subs, recorded, live)
    if response.status_code == 409:
        assert response.json()["error_code"] == "ALREADY_SUBSCRIBED"
        assert fake.sessions == []
    elif response.status_code == 200:
        assert len(fake.sessions) == 1
    else:
        assert fake.sessions == []


# ---------------------------------------------------------------------------
# Webhook route: unverifiable input is a 400 and never touches the database
# ---------------------------------------------------------------------------

signatures = st.text(alphabet=string.ascii_letters + string.digits + "=,._-", min_size=1, max_size=80)


@settings(max_examples=60, deadline=None, suppress_health_check=[HealthCheck.too_slow])
@given(payload=st.binary(max_size=512), signature=signatures)
def test_webhook_that_fails_verification_is_400_and_syncs_nothing(payload, signature):
    sync = AsyncMock()
    with patch(
        "app.routes.payments.stripe_service.handle_webhook",
        side_effect=ValueError("Invalid webhook signature"),
    ), patch("app.routes.payments.sync_webhook_event", sync):
        response = client().post(
            "/api/payments/webhook",
            content=payload,
            headers={"Stripe-Signature": signature, "Content-Type": "application/json"},
        )

    assert response.status_code == 400
    sync.assert_not_awaited()


@settings(max_examples=40, deadline=None, suppress_health_check=[HealthCheck.too_slow])
@given(payload=st.binary(max_size=512))
def test_webhook_without_signature_is_400_and_never_parsed(payload):
    handle = MagicMock()
    sync = AsyncMock()
    with patch("app.routes.payments.stripe_service.handle_webhook", handle), patch(
        "app.routes.payments.sync_webhook_event", sync
    ):
        response = client().post(
            "/api/payments/webhook", content=payload, headers={"Content-Type": "application/json"}
        )

    assert response.status_code == 400
    handle.assert_not_called()
    sync.assert_not_awaited()
