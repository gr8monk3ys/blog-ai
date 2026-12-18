"""
Property-based tests for the Stripe -> database subscription sync.

A bug here gives away a paid tier or takes one from a paying customer, so these
tests drive SubscriptionSyncService with generated webhook sequences against an
in-memory stand-in for Postgres and the quota service, and check:

- every status maps to an allowed tier, and only active/trialing grant a paid one;
- redelivering events (Stripe retries) never changes the outcome and never
  records a payment twice;
- reconciliation applies the same status rules and dry runs change nothing.
"""

import asyncio
import importlib
from types import SimpleNamespace
from unittest.mock import patch

from hypothesis import given, settings, strategies as st

from src.types.payments import WebhookEventType

from .stripe_mock import install_mock_stripe, mock_stripe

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
CHECKOUT = WebhookEventType.CHECKOUT_COMPLETED.value
SUB_CREATED = WebhookEventType.SUBSCRIPTION_CREATED.value
SUB_UPDATED = WebhookEventType.SUBSCRIPTION_UPDATED.value
SUB_DELETED = WebhookEventType.SUBSCRIPTION_DELETED.value
# What _resolve_tier_from_subscription returns for each subscription in these tests.
RESOLVED_TIERS = {"sub_1": "pro", "sub_2": "starter", "sub_3": None}

statuses = st.sampled_from(STRIPE_STATUSES) | st.text(max_size=12)
tier_values = st.sampled_from(sorted(ALLOWED_TIERS) + ["enterprise", "", "PRO"])
event_types = st.sampled_from([e.value for e in WebhookEventType] + ["charge.refunded"])


def _sync_module():
    install_mock_stripe()
    return importlib.import_module("src.payments.subscription_sync")


def _mapped(tier_value: str) -> str:
    return tier_value if tier_value in ALLOWED_TIERS else "free"


class FakeBilling:
    """In-memory Postgres tables + quota service the sync service writes to."""

    def __init__(self, tiers=None):
        self.tiers = dict(tiers or {})
        self.processed: set = set()
        self.payments: list = []
        self.failures: list = []

    async def set_user_tier(self, user_id, tier):
        self.tiers[user_id] = tier.value

    async def fetchrow(self, query, *args):
        if "FROM stripe_webhook_events" in query:
            return {"exists": 1} if args[0] in self.processed else None
        return None

    async def execute(self, query, *args):
        if "INSERT INTO stripe_webhook_events" in query:
            self.processed.add(args[0])
        elif "INSERT INTO payments" in query:
            self.payments.append(args)
        elif "INSERT INTO payment_failures" in query:
            self.failures.append(args)
        return "OK"

    def snapshot(self):
        return (
            dict(self.tiers),
            sorted(self.processed),
            list(self.payments),
            list(self.failures),
        )


async def _resolve(subscription_id):
    return RESOLVED_TIERS.get(subscription_id)


async def _no_user(customer_id):
    return None


def _deliver(events, billing):
    """Run each webhook result through a fresh service backed by `billing`."""
    sync_module = _sync_module()
    with patch.object(sync_module, "get_quota_service", return_value=billing), patch.object(
        sync_module, "db_fetchrow", billing.fetchrow
    ), patch.object(sync_module, "db_execute", billing.execute):
        service = sync_module.SubscriptionSyncService()
        service._use_db = True
        service._resolve_tier_from_subscription = _resolve
        service._get_user_id_from_customer = _no_user

        async def run():
            return [await service.sync_webhook_event(dict(e)) for e in events]

        return asyncio.run(run())


@st.composite
def webhook_events(draw, max_events=8):
    """Distinct webhook results (unique event ids) as handle_webhook emits them."""
    count = draw(st.integers(min_value=1, max_value=max_events))
    return [
        {
            "event_type": draw(event_types),
            "event_id": f"evt_{i}",
            "user_id": draw(st.sampled_from(["user-aaaaaaaa", "user-bbbbbbbb"])),
            "customer_id": "cus_1",
            "subscription_id": draw(st.sampled_from(sorted(RESOLVED_TIERS))),
            "tier": draw(tier_values),
            "status": draw(statuses),
            "cancel_at_period_end": draw(st.booleans()),
            "amount_paid": draw(st.integers(min_value=0, max_value=10**7)),
            "attempt_count": draw(st.integers(min_value=1, max_value=4)),
        }
        for i in range(count)
    ]


def _model_tiers(events, initial):
    """The tier each user should end on, from the documented sync rules."""
    tiers = dict(initial)
    for e in events:
        user, kind, status = e["user_id"], e["event_type"], e["status"]
        if kind == SUB_CREATED:
            tiers[user] = _mapped(e["tier"]) if status in PAID else "free"
        elif kind == SUB_UPDATED:
            if status in PAID:
                tiers[user] = _mapped(e["tier"])
            elif status != "past_due":
                tiers[user] = "free"
        elif kind == SUB_DELETED:
            tiers[user] = "free"
        elif kind == CHECKOUT:
            resolved = RESOLVED_TIERS.get(e["subscription_id"])
            if resolved and resolved != "free":
                tiers[user] = _mapped(resolved)
    return tiers


# ---------------------------------------------------------------------------
# Tier mapping
# ---------------------------------------------------------------------------


@given(st.text())
def test_tier_mapping_is_total_and_only_yields_allowed_tiers(value):
    tier = _sync_module()._map_payments_tier_to_usage_tier(value)
    assert tier.value in ALLOWED_TIERS
    assert tier.value == (value if value in ALLOWED_TIERS else "free")


@settings(max_examples=60, deadline=None)
@given(status=statuses, tier=tier_values, before=st.sampled_from(sorted(ALLOWED_TIERS)))
def test_subscription_updated_grants_paid_tier_only_while_paying(status, tier, before):
    billing = FakeBilling({"user-aaaaaaaa": before})
    [result] = _deliver(
        [{"event_type": SUB_UPDATED, "event_id": "evt_1", "user_id": "user-aaaaaaaa",
          "subscription_id": "sub_1", "tier": tier, "status": status}],
        billing,
    )

    after = billing.tiers["user-aaaaaaaa"]
    assert after in ALLOWED_TIERS
    assert result["tier"] in ALLOWED_TIERS
    if status in PAID:
        assert after == _mapped(tier)
    elif status == "past_due":
        assert after == before  # grace period: Stripe is still retrying
    else:
        assert after == "free"


@settings(max_examples=60, deadline=None)
@given(status=statuses, tier=tier_values)
def test_subscription_created_never_grants_a_paid_tier_before_payment(status, tier):
    billing = FakeBilling({"user-aaaaaaaa": "free"})
    _deliver(
        [{"event_type": SUB_CREATED, "event_id": "evt_1", "user_id": "user-aaaaaaaa",
          "subscription_id": "sub_1", "tier": tier, "status": status}],
        billing,
    )

    after = billing.tiers["user-aaaaaaaa"]
    assert after == (_mapped(tier) if status in PAID else "free")


@settings(max_examples=60, deadline=None)
@given(events=webhook_events(), before=st.sampled_from(sorted(ALLOWED_TIERS)))
def test_any_event_sequence_follows_the_status_rules(events, before):
    initial = {"user-aaaaaaaa": before, "user-bbbbbbbb": before}
    billing = FakeBilling(initial)
    _deliver(events, billing)

    assert billing.tiers == _model_tiers(events, initial)
    assert set(billing.tiers.values()) <= ALLOWED_TIERS
    # Every event is recorded once, so a retry of any of them is recognised.
    assert billing.processed == {e["event_id"] for e in events}


# ---------------------------------------------------------------------------
# Idempotency: Stripe delivers at least once and may retry any event
# ---------------------------------------------------------------------------


@st.composite
def redelivered(draw):
    events = draw(webhook_events())
    indices = list(range(len(events)))
    extras = draw(st.lists(st.sampled_from(indices), min_size=1, max_size=2 * len(events)))
    order = draw(st.permutations(indices + extras))
    return events, order


@settings(max_examples=60, deadline=None)
@given(case=redelivered(), before=st.sampled_from(sorted(ALLOWED_TIERS)))
def test_redelivered_events_change_nothing(case, before):
    events, order = case
    initial = {"user-aaaaaaaa": before, "user-bbbbbbbb": before}

    once_order = list(dict.fromkeys(order))  # first delivery of each event
    once = FakeBilling(initial)
    _deliver([events[i] for i in once_order], once)

    retried = FakeBilling(initial)
    results = _deliver([events[i] for i in order], retried)

    assert retried.snapshot() == once.snapshot()
    seen = set()
    for i, result in zip(order, results):
        if i in seen:
            assert result["synced"] is False
            assert result["reason"] == "duplicate_event"
        seen.add(i)


@settings(max_examples=60, deadline=None)
@given(events=webhook_events(), repeats=st.integers(min_value=2, max_value=4))
def test_each_paid_invoice_is_recorded_exactly_once(events, repeats):
    billing = FakeBilling()
    _deliver(events * repeats, billing)

    paid = [e for e in events if e["event_type"] == WebhookEventType.INVOICE_PAID.value]
    failed = [e for e in events if e["event_type"] == WebhookEventType.INVOICE_PAYMENT_FAILED.value]
    assert len(billing.payments) == len(paid)
    assert len(billing.failures) == len(failed)
    # Recorded amounts are exactly what Stripe reported, never more.
    assert sorted(p[2] for p in billing.payments) == sorted(e["amount_paid"] for e in paid)


# ---------------------------------------------------------------------------
# Reconciliation: the nightly safety net for missed webhooks
# ---------------------------------------------------------------------------


class _Subscription(dict):
    def __init__(self, status, price_id):
        super().__init__(items={"data": [{"price": {"id": price_id}}]})
        self.status = status


@st.composite
def reconcile_rows(draw):
    count = draw(st.integers(min_value=1, max_value=6))
    rows, stripe_subs = [], {}
    for i in range(count):
        customer_id = draw(st.sampled_from([f"cus_{i}", None]))
        rows.append({
            "user_id": f"user-{i:08d}",
            "tier": draw(st.sampled_from(["starter", "pro", "business"])),
            "customer_id": customer_id,
            "subscription_id": draw(st.sampled_from([f"sub_{i}", None])),
        })
        if customer_id:
            has_sub = draw(st.booleans())
            stripe_subs[customer_id] = (
                [_Subscription(draw(statuses), f"price_{draw(st.sampled_from(sorted(ALLOWED_TIERS)))}")]
                if has_sub
                else []
            )
    return rows, stripe_subs


def _reconcile(rows, stripe_subs, dry_run):
    sync_module = _sync_module()
    stripe_service = importlib.import_module("src.payments.stripe_service").stripe_service
    billing = FakeBilling({r["user_id"]: r["tier"] for r in rows})

    def list_subscriptions(customer, status, limit):
        return SimpleNamespace(data=stripe_subs[customer])

    async def fetch(query, *args):
        return rows

    with patch.object(sync_module, "get_quota_service", return_value=billing), patch.object(
        sync_module, "db_fetch", fetch
    ), patch.object(mock_stripe.Subscription, "list", list_subscriptions), patch.object(
        stripe_service, "_api_key", "sk_test_reconcile"
    ), patch.object(
        stripe_service,
        "get_tier_for_price_id",
        lambda price_id: SimpleNamespace(value=price_id.removeprefix("price_")),
    ):
        service = sync_module.SubscriptionSyncService()
        service._use_db = True
        summary = asyncio.run(service.reconcile_subscriptions(dry_run=dry_run))
    return summary, billing.tiers


@settings(max_examples=60, deadline=None)
@given(case=reconcile_rows())
def test_reconciliation_applies_the_webhook_status_rules(case):
    rows, stripe_subs = case
    summary, tiers = _reconcile(rows, stripe_subs, dry_run=False)

    for row in rows:
        user, before, customer = row["user_id"], row["tier"], row["customer_id"]
        if not customer:
            expected = before  # nothing to look up in Stripe
        elif not stripe_subs[customer]:
            expected = "free"
        else:
            sub = stripe_subs[customer][0]
            stripe_tier = sub["items"]["data"][0]["price"]["id"].removeprefix("price_")
            if sub.status in PAID:
                expected = stripe_tier
            elif sub.status == "past_due":
                expected = before
            else:
                expected = "free"
        assert tiers[user] == expected, (row, stripe_subs.get(customer))

    assert summary["errors"] == 0
    assert summary["checked"] == len(rows)
    assert summary["fixed"] == summary["mismatches_found"] <= summary["checked"]


@settings(max_examples=40, deadline=None)
@given(case=reconcile_rows())
def test_reconciliation_dry_run_changes_nothing_but_reports_the_same(case):
    rows, stripe_subs = case
    dry_summary, dry_tiers = _reconcile(rows, stripe_subs, dry_run=True)
    real_summary, _ = _reconcile(rows, stripe_subs, dry_run=False)

    assert dry_tiers == {r["user_id"]: r["tier"] for r in rows}
    assert dry_summary["fixed"] == 0
    assert dry_summary["mismatches_found"] == real_summary["mismatches_found"]
    assert all(d.get("applied") is False for d in dry_summary["details"])
