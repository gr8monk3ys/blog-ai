"""
Stripe handlers against objects built by the real, installed Stripe SDK.

Every other payment test replaces the `stripe` module with a MagicMock and feeds
the handlers plain dicts. That hid a production bug: from stripe 13 a
StripeObject is no longer a dict, so `event["data"]["object"].get(...)` raises
AttributeError. With the locked SDK (15.x) every handled webhook returned 500
and no paid plan was ever activated. These tests sign a payload, run it through
the SDK's own `Webhook.construct_event`, and hand the result to the handlers.
"""

import asyncio
import hashlib
import hmac
import importlib
import json
import os
import sys
import time
from contextlib import contextmanager
from unittest.mock import MagicMock, patch

import pytest

WEBHOOK_SECRET = "whsec_test_secret_for_unit_tests"
ENV = {
    "STRIPE_SECRET_KEY": "sk_test_dummy",
    "STRIPE_WEBHOOK_SECRET": WEBHOOK_SECRET,
    "STRIPE_PRICE_ID_STARTER_MONTHLY": "price_starter_m",
    "STRIPE_PRICE_ID_PRO_MONTHLY": "price_pro_m",
}


@contextmanager
def real_stripe():
    """Yield the real `stripe` module even if another test installed the mock."""
    mocked = {
        name: module
        for name, module in sys.modules.items()
        if (name == "stripe" or name.startswith("stripe."))
        and isinstance(module, MagicMock)
    }
    for name in mocked:
        del sys.modules[name]
    try:
        stripe = importlib.import_module("stripe")
        previous_key = stripe.api_key
        try:
            yield stripe
        finally:
            stripe.api_key = previous_key
    finally:
        sys.modules.update(mocked)


@contextmanager
def service_on_real_sdk():
    """A StripeService bound to the real SDK, plus that SDK module."""
    # `src.payments` re-exports the `stripe_service` instance under the same
    # name as the submodule, so resolve the module through the import system.
    service_module = importlib.import_module("src.payments.stripe_service")

    with (
        real_stripe() as stripe,
        patch.dict(os.environ, ENV, clear=False),
        patch.object(service_module, "stripe", stripe),
        patch.object(
            service_module,
            "SignatureVerificationError",
            stripe.SignatureVerificationError,
        ),
    ):
        yield service_module.StripeService(), stripe


def signed(event: dict, secret: str = WEBHOOK_SECRET) -> tuple[bytes, str]:
    payload = json.dumps(event)
    timestamp = int(time.time())
    signature = hmac.new(
        secret.encode(), f"{timestamp}.{payload}".encode(), hashlib.sha256
    ).hexdigest()
    return payload.encode(), f"t={timestamp},v1={signature}"


def event(event_type: str, obj: dict) -> dict:
    return {
        "id": "evt_real_sdk_1",
        "object": "event",
        "type": event_type,
        "data": {"object": obj},
    }


def test_sdk_objects_are_not_dicts():
    """The premise of this file: if this ever fails the guard can be dropped."""
    with real_stripe() as stripe:
        payload, header = signed(
            event("checkout.session.completed", {"object": "checkout.session"})
        )
        obj = stripe.Webhook.construct_event(payload, header, WEBHOOK_SECRET)["data"][
            "object"
        ]
        if isinstance(obj, dict):
            pytest.skip("installed stripe SDK still returns dict-based objects")
        with pytest.raises(AttributeError):
            obj.get("customer")


def test_checkout_completed_webhook_is_parsed():
    with service_on_real_sdk() as (service, _):
        payload, header = signed(
            event(
                "checkout.session.completed",
                {
                    "id": "cs_1",
                    "object": "checkout.session",
                    "customer": "cus_1",
                    "subscription": "sub_1",
                    "metadata": {"user_id": "user_1"},
                    "mode": "subscription",
                    "payment_status": "paid",
                    "amount_total": 1900,
                    "currency": "usd",
                    "customer_details": {"email": "ada@example.com", "name": "Ada Lovelace"},
                },
            )
        )

        result = service.handle_webhook(payload, header)

    assert result == {
        "event_type": "checkout.session.completed",
        "event_id": "evt_real_sdk_1",
        "customer_id": "cus_1",
        "subscription_id": "sub_1",
        "user_id": "user_1",
        "mode": "subscription",
        "payment_status": "paid",
        "amount_total": 1900,
        "currency": "usd",
        "customer_email": "ada@example.com",
        "customer_name": "Ada Lovelace",
    }


@pytest.mark.parametrize(
    "event_type",
    ["customer.subscription.created", "customer.subscription.updated"],
)
def test_subscription_webhook_resolves_the_paid_tier(event_type):
    with service_on_real_sdk() as (service, _):
        payload, header = signed(
            event(
                event_type,
                {
                    "id": "sub_1",
                    "object": "subscription",
                    "customer": "cus_1",
                    "status": "active",
                    "cancel_at_period_end": False,
                    "metadata": {"user_id": "user_1"},
                    "items": {
                        "object": "list",
                        "data": [{"id": "si_1", "price": {"id": "price_pro_m"}}],
                    },
                },
            )
        )

        result = service.handle_webhook(payload, header)

    assert result["user_id"] == "user_1"
    assert result["subscription_id"] == "sub_1"
    assert result["status"] == "active"
    assert result["tier"] == "pro"


@pytest.mark.parametrize(
    "invoice_fields",
    [
        {"subscription": "sub_1"},
        # API versions >= 2025-03-31 nest the subscription under `parent`.
        {
            "parent": {
                "type": "subscription_details",
                "subscription_details": {"subscription": "sub_1"},
            }
        },
    ],
)
def test_invoice_paid_webhook_finds_the_subscription(invoice_fields):
    with service_on_real_sdk() as (service, _):
        payload, header = signed(
            event(
                "invoice.paid",
                {
                    "id": "in_1",
                    "object": "invoice",
                    "customer": "cus_1",
                    "amount_paid": 4900,
                    **invoice_fields,
                },
            )
        )

        result = service.handle_webhook(payload, header)

    assert result["customer_id"] == "cus_1"
    assert result["subscription_id"] == "sub_1"
    assert result["amount_paid"] == 4900


def test_forged_signature_is_still_rejected():
    with service_on_real_sdk() as (service, _):
        payload, header = signed(
            event("checkout.session.completed", {"object": "checkout.session"}),
            secret="whsec_not_the_configured_secret",
        )

        with pytest.raises(ValueError, match="Invalid webhook signature"):
            service.handle_webhook(payload, header)


def _subscription(stripe, **overrides):
    return stripe.Subscription.construct_from(
        {
            "id": "sub_1",
            "object": "subscription",
            "status": "active",
            "cancel_at_period_end": False,
            "items": {
                "object": "list",
                "data": [
                    {
                        "id": "si_1",
                        "current_period_end": 1900000000,
                        "price": {"id": "price_pro_m"},
                    }
                ],
            },
            **overrides,
        },
        "sk_test_dummy",
    )


def test_subscription_status_reads_period_end_from_the_item():
    """`subscription.current_period_end` no longer exists on current API versions."""
    with service_on_real_sdk() as (service, stripe):
        listing = MagicMock(data=[_subscription(stripe)])
        with patch.object(stripe.Subscription, "list", return_value=listing):
            status = asyncio.run(service.get_subscription_status("cus_1"))

    assert status.has_subscription is True
    assert status.tier.value == "pro"
    assert status.current_period_end == 1900000000


def test_subscription_status_still_reads_a_top_level_period_end():
    with service_on_real_sdk() as (service, stripe):
        listing = MagicMock(data=[_subscription(stripe, current_period_end=1800000000)])
        with patch.object(stripe.Subscription, "list", return_value=listing):
            status = asyncio.run(service.get_subscription_status("cus_1"))

    assert status.current_period_end == 1800000000


def test_live_subscription_is_read_from_a_real_subscription_object():
    """Checkout and subscription events apply the subscription Stripe returns now."""
    with service_on_real_sdk() as (service, stripe):
        with patch.object(
            stripe.Subscription,
            "retrieve",
            return_value=_subscription(stripe, status="trialing", cancel_at_period_end=True),
        ) as retrieve:
            live = asyncio.run(service.retrieve_subscription("sub_1"))

    retrieve.assert_called_once_with("sub_1")
    assert live.id == "sub_1"
    assert live.status == "trialing"
    assert live.cancel_at_period_end is True
    assert live.current_period_end == 1900000000  # read from the item
    assert service.get_tier_for_price_id(live.price_id).value == "pro"


def test_live_subscription_still_reads_a_top_level_period_end():
    with service_on_real_sdk() as (service, stripe):
        with patch.object(
            stripe.Subscription,
            "retrieve",
            return_value=_subscription(stripe, current_period_end=1800000000),
        ):
            live = asyncio.run(service.retrieve_subscription("sub_1"))

    assert live.current_period_end == 1800000000


@pytest.mark.parametrize(
    "event_type,obj,expected",
    [
        (
            "charge.refunded",
            {"id": "ch_1", "object": "charge", "customer": "cus_1", "refunded": True},
            {"charge_id": "ch_1"},
        ),
        (
            "charge.dispute.closed",
            {"id": "dp_1", "object": "dispute", "charge": "ch_1", "status": "lost"},
            {"charge_id": "ch_1", "dispute_status": "lost"},
        ),
    ],
)
def test_charge_webhooks_are_parsed(event_type, obj, expected):
    with service_on_real_sdk() as (service, stripe):
        payload, header = signed(event(event_type, obj))
        result = service.handle_webhook(payload, header)

    assert result["event_type"] == event_type
    assert {k: result[k] for k in expected} == expected


def test_charge_link_is_read_from_real_charge_and_invoice_objects():
    """Current API versions link a charge to its invoice through an invoice payment."""
    with service_on_real_sdk() as (service, stripe):
        charge = stripe.Charge.construct_from(
            {"id": "ch_1", "object": "charge", "amount": 1900, "amount_refunded": 500,
             "refunded": False, "payment_intent": "pi_1"},
            "sk_test_dummy",
        )
        payments = stripe.ListObject.construct_from(
            {"object": "list", "data": [
                {"id": "inpay_1", "object": "invoice_payment", "invoice": "in_1"},
            ]},
            "sk_test_dummy",
        )
        invoice = stripe.Invoice.construct_from(
            {"id": "in_1", "object": "invoice", "customer": "cus_1", "amount_paid": 1900,
             "parent": {"subscription_details": {"subscription": "sub_1"}},
             "lines": {"object": "list", "data": [
                 {"id": "il_1", "object": "line_item",
                  "period": {"start": 1700000000, "end": 1702592000}},
             ]}},
            "sk_test_dummy",
        )
        with patch.object(stripe.Charge, "retrieve", return_value=charge), patch.object(
            stripe.InvoicePayment, "list", return_value=payments
        ) as list_payments, patch.object(stripe.Invoice, "retrieve", return_value=invoice):
            link = asyncio.run(service.retrieve_charge_link("ch_1"))

    list_payments.assert_called_once_with(
        payment={"type": "payment_intent", "payment_intent": "pi_1"}, limit=1
    )
    assert (link.invoice_id, link.subscription_id, link.customer_id) == ("in_1", "sub_1", "cus_1")
    assert (link.amount, link.amount_refunded, link.fully_refunded) == (1900, 500, False)
    assert link.period_end == 1702592000


def test_live_subscription_without_a_status_is_refused():
    """A response Stripe would never send is a failed retrieve, not a free tier."""
    from pydantic import ValidationError

    with service_on_real_sdk() as (service, stripe):
        broken = stripe.Subscription.construct_from(
            {"id": "sub_1", "object": "subscription"}, "sk_test_dummy"
        )
        with patch.object(stripe.Subscription, "retrieve", return_value=broken):
            with pytest.raises(ValidationError):
                asyncio.run(service.retrieve_subscription("sub_1"))


def test_user_is_found_from_a_real_customer_object():
    from src.payments.subscription_sync import SubscriptionSyncService

    with real_stripe() as stripe:
        stripe.api_key = "sk_test_dummy"
        customer = stripe.Customer.construct_from(
            {"id": "cus_1", "object": "customer", "metadata": {"user_id": "user_1"}},
            "sk_test_dummy",
        )
        sync = SubscriptionSyncService()
        sync._use_db = False
        with patch.object(stripe.Customer, "retrieve", return_value=customer):
            user_id = asyncio.run(sync._get_user_id_from_customer("cus_1"))

    assert user_id == "user_1"
