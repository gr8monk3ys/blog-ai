"""
Property-based tests for StripeService: price -> tier lookup, webhook parsing,
webhook signature checking and the live subscription status.

The Stripe SDK is replaced by small fakes patched into the service module, so
these run without the network and whichever SDK version is installed.
"""

import asyncio
import hashlib
import hmac
import importlib
import json
import os
import string
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from hypothesis import given, settings, strategies as st

from .stripe_mock import MockSignatureVerificationError, install_mock_stripe

install_mock_stripe()

ALLOWED_TIERS = {"free", "starter", "pro", "business"}
PAID = {"active", "trialing"}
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
PRICE_ENV = [
    ("STARTER_MONTHLY", "starter"),
    ("STARTER_YEARLY", "starter"),
    ("PRO_MONTHLY", "pro"),
    ("PRO_YEARLY", "pro"),
    ("BUSINESS_MONTHLY", "business"),
    ("BUSINESS_YEARLY", "business"),
]
SECRET = "whsec_property_tests"

statuses = st.sampled_from(STRIPE_STATUSES) | st.text(max_size=12)
price_ids = st.text(alphabet=string.ascii_letters + string.digits + "_", min_size=1, max_size=24)


def _module():
    install_mock_stripe()
    return importlib.import_module("src.payments.stripe_service")


@st.composite
def price_configs(draw):
    """STRIPE_PRICE_ID_* env vars (distinct ids, any subset set) and id -> tier."""
    ids = draw(st.lists(price_ids, min_size=len(PRICE_ENV), max_size=len(PRICE_ENV), unique=True))
    keep = draw(st.lists(st.booleans(), min_size=len(PRICE_ENV), max_size=len(PRICE_ENV)))
    env, tiers = {}, {}
    for (name, tier), price_id, present in zip(PRICE_ENV, ids, keep):
        if present:
            env[f"STRIPE_PRICE_ID_{name}"] = price_id
            tiers[price_id] = tier
    return env, tiers


def _service(module, env):
    """A StripeService built against `env` (patch the SDK in first)."""
    full_env = {"STRIPE_SECRET_KEY": "sk_test_props", "STRIPE_WEBHOOK_SECRET": SECRET, **env}
    with patch.dict(os.environ, full_env, clear=True):
        return module.StripeService()


class _Patched:
    """Patch the SDK (and its signature error class) into the service module."""

    def __init__(self, module, fake_stripe):
        self._patches = [
            patch.object(module, "stripe", fake_stripe),
            patch.object(module, "SignatureVerificationError", MockSignatureVerificationError),
        ]

    def __enter__(self):
        for p in self._patches:
            p.start()

    def __exit__(self, *exc):
        for p in reversed(self._patches):
            p.stop()


# ---------------------------------------------------------------------------
# Price -> tier
# ---------------------------------------------------------------------------


@settings(deadline=None)
@given(config=price_configs(), data=st.data())
def test_price_lookup_is_total_and_only_configured_prices_are_paid(config, data):
    env, tiers = config
    module = _module()
    with _Patched(module, SimpleNamespace()):
        service = _service(module, env)
    choices = st.text(max_size=30) | (st.sampled_from(sorted(tiers)) if tiers else st.nothing())
    probe = data.draw(choices)

    tier = service.get_tier_for_price_id(probe)
    assert tier.value in ALLOWED_TIERS
    assert tier.value == tiers.get(probe, "free")
    assert service.is_configured_price_id(probe) == (probe in tiers)
    assert service.has_configured_plans == bool(tiers)


@settings(deadline=None)
@given(config=price_configs())
def test_every_configured_price_round_trips_to_its_tier(config):
    env, tiers = config
    module = _module()
    with _Patched(module, SimpleNamespace()):
        service = _service(module, env)

    for tier in (module.SubscriptionTier.STARTER, module.SubscriptionTier.PRO, module.SubscriptionTier.BUSINESS):
        for interval in module.SubscriptionInterval:
            price_id = service.get_price_id_for_tier_interval(tier, interval)
            if price_id is not None:
                assert service.get_tier_for_price_id(price_id) == tier
    assert service.get_tier_for_price_id("").value == "free"


# ---------------------------------------------------------------------------
# Webhook parsing
# ---------------------------------------------------------------------------


def _handle(module, env, event):
    fake = SimpleNamespace(
        Webhook=SimpleNamespace(construct_event=lambda payload, sig, secret: event)
    )
    with _Patched(module, fake):
        service = _service(module, env)
        return service.handle_webhook(b"{}", "t=1,v1=sig")


@settings(max_examples=60, deadline=None)
@given(
    config=price_configs(),
    kind=st.sampled_from(["customer.subscription.created", "customer.subscription.updated"]),
    status=statuses,
    price_choice=st.booleans(),
    random_price=price_ids,
    user_id=st.text(max_size=20),
    cancel=st.booleans(),
)
def test_subscription_events_yield_an_allowed_tier_for_any_price_and_status(
    config, kind, status, price_choice, random_price, user_id, cancel
):
    env, tiers = config
    price_id = sorted(tiers)[0] if (price_choice and tiers) else random_price
    event = {
        "id": "evt_props",
        "type": kind,
        "data": {
            "object": {
                "id": "sub_1",
                "customer": "cus_1",
                "status": status,
                "cancel_at_period_end": cancel,
                "metadata": {"user_id": user_id},
                "items": {"data": [{"price": {"id": price_id}}]},
            }
        },
    }

    result = _handle(_module(), env, event)

    assert result["event_type"] == kind
    assert result["event_id"] == "evt_props"
    assert result["status"] == status
    assert result["user_id"] == user_id
    assert result["tier"] in ALLOWED_TIERS
    assert result["tier"] == tiers.get(price_id, "free")


@settings(deadline=None)
@given(
    kind=st.sampled_from(["invoice.paid", "invoice.payment_failed"]),
    subscription_id=st.text(alphabet=string.ascii_letters + string.digits + "_", min_size=1, max_size=20),
    basil=st.booleans(),
    amount=st.integers(min_value=0, max_value=10**8),
)
def test_invoice_events_find_the_subscription_on_old_and_new_api_versions(
    kind, subscription_id, basil, amount
):
    invoice = {"customer": "cus_1", "amount_paid": amount, "attempt_count": 1}
    if basil:  # 2025-03-31 moved it under parent.subscription_details
        invoice["parent"] = {"subscription_details": {"subscription": subscription_id}}
    else:
        invoice["subscription"] = subscription_id
    event = {"id": "evt_inv", "type": kind, "data": {"object": invoice}}

    result = _handle(_module(), {}, event)

    assert result["subscription_id"] == subscription_id
    if kind == "invoice.paid":
        assert result["amount_paid"] == amount


ids = st.text(alphabet=string.ascii_letters + string.digits + "_", min_size=1, max_size=20)


@settings(deadline=None)
@given(invoice_id=ids, charge_id=ids, dispute_status=st.text(max_size=16), expanded=st.booleans())
def test_charge_events_carry_the_charge_and_dispute_outcome(
    invoice_id, charge_id, dispute_status, expanded
):
    paid = _handle(_module(), {}, {
        "id": "evt_paid", "type": "invoice.paid",
        "data": {"object": {"id": invoice_id, "customer": "cus_1", "amount_paid": 1}},
    })
    refunded = _handle(_module(), {}, {
        "id": "evt_refund", "type": "charge.refunded",
        "data": {"object": {"id": charge_id, "customer": "cus_1", "refunded": True}},
    })
    dispute = _handle(_module(), {}, {
        "id": "evt_dispute", "type": "charge.dispute.closed",
        "data": {"object": {
            "id": "dp_1",
            "charge": {"id": charge_id} if expanded else charge_id,
            "status": dispute_status,
        }},
    })

    assert paid["invoice_id"] == invoice_id
    assert refunded["charge_id"] == charge_id
    assert dispute["charge_id"] == charge_id
    assert dispute["dispute_status"] == dispute_status


class _Calls:
    """Fake Charge / InvoicePayment / Invoice endpoints that count their calls."""

    def __init__(self, charge, invoice_payments, invoices):
        self.calls = []
        self.Charge = SimpleNamespace(retrieve=self._wrap("charge", lambda cid: charge))
        self.InvoicePayment = SimpleNamespace(
            list=self._wrap("invoice_payments", lambda **kw: {"data": invoice_payments(kw)})
        )
        self.Invoice = SimpleNamespace(
            retrieve=self._wrap("invoice", lambda iid: invoices[iid])
        )

    def _wrap(self, name, fn):
        def call(*args, **kwargs):
            self.calls.append(name)
            return fn(*args, **kwargs)
        return call


@settings(max_examples=60, deadline=None)
@given(
    invoice_id=ids,
    subscription_id=ids,
    amount=st.integers(min_value=0, max_value=10**7),
    refunded_amount=st.integers(min_value=0, max_value=10**7),
    refunded=st.booleans(),
    legacy=st.booleans(),
    basil_invoice=st.booleans(),
    period_ends=st.lists(st.integers(min_value=1, max_value=4_000_000_000), max_size=4),
)
def test_a_charge_links_to_its_subscription_invoice_on_old_and_new_api_versions(
    invoice_id, subscription_id, amount, refunded_amount, refunded, legacy,
    basil_invoice, period_ends,
):
    charge = {"id": "ch_1", "amount": amount, "amount_refunded": refunded_amount,
              "refunded": refunded, "payment_intent": "pi_1"}
    if legacy:  # before 2025-03-31 (basil) a charge carried its invoice
        charge["invoice"] = invoice_id
    invoice = {
        "id": invoice_id, "customer": "cus_1", "amount_paid": amount,
        "lines": {"data": [{"period": {"start": 0, "end": end}} for end in period_ends]},
    }
    if basil_invoice:
        invoice["parent"] = {"subscription_details": {"subscription": subscription_id}}
    else:
        invoice["subscription"] = subscription_id

    def invoice_payments(kwargs):
        assert kwargs["payment"] == {"type": "payment_intent", "payment_intent": "pi_1"}
        return [{"invoice": invoice_id}]

    fake = _Calls(charge, invoice_payments, {invoice_id: invoice})
    module = _module()
    with _Patched(module, fake):
        link = asyncio.run(_service(module, {}).retrieve_charge_link("ch_1"))

    assert link.invoice_id == invoice_id
    assert link.subscription_id == subscription_id
    assert link.customer_id == "cus_1"
    assert (link.amount, link.amount_refunded, link.refunded) == (amount, refunded_amount, refunded)
    assert link.invoice_amount_paid == amount
    assert link.period_end == (max(period_ends) if period_ends else None)
    assert ("invoice_payments" in fake.calls) is not legacy


@settings(max_examples=30, deadline=None)
@given(has_payment=st.booleans())
def test_a_charge_that_paid_no_subscription_invoice_has_no_link(has_payment):
    charge = {"id": "ch_1", "amount": 500, "amount_refunded": 500, "refunded": True,
              "payment_intent": "pi_1"}
    standalone = {"id": "in_1", "customer": "cus_1", "amount_paid": 500, "lines": {"data": []}}
    fake = _Calls(
        charge,
        lambda kwargs: [{"invoice": "in_1"}] if has_payment else [],
        {"in_1": standalone},  # an invoice outside any subscription
    )
    module = _module()
    with _Patched(module, fake):
        link = asyncio.run(_service(module, {}).retrieve_charge_link("ch_1"))

    assert link is None
    assert ("invoice" in fake.calls) is has_payment


def test_a_charge_lookup_error_propagates():
    def down(charge_id):
        raise ConnectionError("stripe unreachable")

    fake = SimpleNamespace(Charge=SimpleNamespace(retrieve=down))
    module = _module()
    with _Patched(module, fake), pytest.raises(ConnectionError):
        asyncio.run(_service(module, {}).retrieve_charge_link("ch_1"))


# ---------------------------------------------------------------------------
# Signature verification: only the exact signed bytes are accepted
# ---------------------------------------------------------------------------


def _sign(payload: bytes, secret: str, timestamp: int) -> str:
    mac = hmac.new(secret.encode(), f"{timestamp}.".encode() + payload, hashlib.sha256)
    return f"t={timestamp},v1={mac.hexdigest()}"


def _construct_event(payload, sig_header, secret):
    """Stripe's v1 scheme: HMAC-SHA256 over "<t>.<payload>" with the endpoint secret."""
    try:
        parts = dict(item.split("=", 1) for item in sig_header.split(","))
        expected = _sign(payload, secret, int(parts["t"]))
    except (KeyError, ValueError) as exc:
        raise MockSignatureVerificationError("unparseable header") from exc
    if not hmac.compare_digest(expected.encode(), sig_header.encode()):
        raise MockSignatureVerificationError("signature mismatch")
    return json.loads(payload)


def _verify(payload: bytes, header: str):
    module = _module()
    fake = SimpleNamespace(Webhook=SimpleNamespace(construct_event=_construct_event))
    with _Patched(module, fake):
        service = _service(module, {})
        return service.handle_webhook(payload, header)


events = st.fixed_dictionaries(
    {
        "id": st.text(alphabet=string.ascii_letters + string.digits, min_size=1, max_size=12),
        "type": st.sampled_from(["invoice.paid", "checkout.session.completed", "charge.refunded"]),
        "data": st.fixed_dictionaries(
            {
                "object": st.fixed_dictionaries(
                    {
                        "customer": st.text(max_size=12),
                        "amount_paid": st.integers(min_value=0, max_value=10**6),
                        "metadata": st.dictionaries(st.text(max_size=8), st.text(max_size=8), max_size=2),
                    }
                )
            }
        ),
    }
)
timestamps = st.integers(min_value=1, max_value=4_000_000_000)


@settings(max_examples=60, deadline=None)
@given(event=events, timestamp=timestamps)
def test_correctly_signed_payload_is_accepted(event, timestamp):
    payload = json.dumps(event).encode()
    result = _verify(payload, _sign(payload, SECRET, timestamp))
    assert result["event_id"] == event["id"]
    assert result["event_type"] == event["type"]


@settings(max_examples=100, deadline=None)
@given(event=events, timestamp=timestamps, data=st.data())
def test_any_tampered_payload_is_rejected(event, timestamp, data):
    payload = json.dumps(event).encode()
    header = _sign(payload, SECRET, timestamp)
    index = data.draw(st.integers(min_value=0, max_value=len(payload) - 1))
    flip = data.draw(st.integers(min_value=1, max_value=255))
    tampered = payload[:index] + bytes([payload[index] ^ flip]) + payload[index + 1 :]

    with pytest.raises(ValueError, match="Invalid webhook signature"):
        _verify(tampered, header)


@settings(max_examples=60, deadline=None)
@given(
    event=events,
    timestamp=timestamps,
    other_secret=st.text(min_size=1, max_size=30).filter(lambda s: s != SECRET),
)
def test_payload_signed_with_another_secret_is_rejected(event, timestamp, other_secret):
    payload = json.dumps(event).encode()
    with pytest.raises(ValueError, match="Invalid webhook signature"):
        _verify(payload, _sign(payload, other_secret, timestamp))


@settings(deadline=None)
@given(header=st.text(max_size=80), payload=st.binary(max_size=200))
def test_garbage_signature_headers_are_rejected(header, payload):
    with pytest.raises(ValueError, match="Invalid webhook signature"):
        _verify(payload, header)


# ---------------------------------------------------------------------------
# Live subscription status
# ---------------------------------------------------------------------------


class _Subscription(dict):
    def __init__(self, status, price_id, cancel, period_end, period_end_on_item):
        item = {"price": {"id": price_id}}
        if period_end_on_item:
            item["current_period_end"] = period_end
        super().__init__(items={"data": [item]})
        self.status = status
        self.cancel_at_period_end = cancel
        if not period_end_on_item:
            self.current_period_end = period_end


@settings(max_examples=60, deadline=None)
@given(
    config=price_configs(),
    has_sub=st.booleans(),
    status=statuses,
    use_configured=st.booleans(),
    random_price=price_ids,
    cancel=st.booleans(),
    period_end=st.integers(min_value=1, max_value=4_000_000_000),
    on_item=st.booleans(),
)
def test_status_reports_a_paid_tier_only_for_a_paying_subscription(
    config, has_sub, status, use_configured, random_price, cancel, period_end, on_item
):
    env, tiers = config
    price_id = sorted(tiers)[0] if (use_configured and tiers) else random_price
    subs = [_Subscription(status, price_id, cancel, period_end, on_item)] if has_sub else []
    fake = SimpleNamespace(
        Subscription=SimpleNamespace(list=lambda **kwargs: SimpleNamespace(data=subs))
    )
    module = _module()
    with _Patched(module, fake):
        service = _service(module, env)
        result = asyncio.run(service.get_subscription_status("cus_1"))

    paying = has_sub and status in PAID
    expected_tier = tiers.get(price_id, "free") if paying else "free"
    assert result.has_subscription is paying
    assert result.tier.value == expected_tier
    assert result.generations_limit == module.PRICING_TIERS[result.tier].generations_per_month
    assert result.customer_id == "cus_1"
    if has_sub:
        assert result.status == status
        assert result.current_period_end == period_end
        assert result.cancel_at_period_end is cancel
