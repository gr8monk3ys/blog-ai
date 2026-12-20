"""
Property-based tests for the Stripe -> database subscription sync.

A bug here gives away a paid tier or takes one from a paying customer, so these
tests drive SubscriptionSyncService with generated webhook sequences against an
in-memory stand-in for Postgres, the quota service and Stripe's live
subscriptions, and check:

- every status maps to an allowed tier, and only active/trialing grant a paid one;
- subscription events and checkout apply the subscription's live state, so any
  delivery order of a set of events ends where Stripe says it should, whatever
  the (possibly stale) payloads said;
- a failed Stripe lookup writes nothing, and retrying it ends where an
  uninterrupted delivery would;
- redelivering events, one after another or concurrently, never changes the
  outcome and never records a payment or grants a tier twice;
- reconciliation applies the same status rules and dry runs change nothing.
"""

import asyncio
import importlib
from types import SimpleNamespace
from unittest.mock import patch

from hypothesis import given, settings, strategies as st

from src.types.payments import LiveSubscription, WebhookEventType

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
SUB_EVENTS = {SUB_CREATED, SUB_UPDATED, SUB_DELETED}
INVOICE_PAID = WebhookEventType.INVOICE_PAID.value
# Each user has one subscription.
USERS = {"user-aaaaaaaa": "sub_1", "user-bbbbbbbb": "sub_2"}

statuses = st.sampled_from(STRIPE_STATUSES) | st.text(max_size=12)
tier_values = st.sampled_from(sorted(ALLOWED_TIERS) + ["enterprise", "", "PRO"])
# Charge events in here carry no charge id, so they are unlinkable and change
# nothing; test_charge_reversal_properties drives them with linked charges.
event_types = st.sampled_from([e.value for e in WebhookEventType] + ["customer.created"])


def _sync_module():
    install_mock_stripe()
    return importlib.import_module("src.payments.subscription_sync")


def _mapped(tier_value: str) -> str:
    return tier_value if tier_value in ALLOWED_TIERS else "free"


@st.composite
def live_subscriptions(draw, subscription_id):
    return LiveSubscription(
        id=subscription_id,
        status=draw(st.sampled_from(STRIPE_STATUSES)),
        price_id=f"price_{draw(tier_values)}",
        cancel_at_period_end=draw(st.booleans()),
    )


class TierWriteFailed(Exception):
    """The quota service's database write failed (it raises; it used to log and return)."""


class FakeBilling:
    """In-memory Postgres tables, quota service and Stripe the sync service uses."""

    def __init__(self, tiers=None, live=None):
        self.tiers = dict(tiers or {})
        self.live = dict(live or {})  # subscription_id -> LiveSubscription
        self.processed: set = set()
        self.grants: list = []
        self.payments: list = []
        self.failures: list = []
        self.unwritable: set = set()  # users whose tier write fails
        self.subscriptions: dict = {}  # subscription_id -> user_id, as recorded

    async def set_user_tier(self, user_id, tier):
        await asyncio.sleep(0)
        if user_id in self.unwritable:
            raise TierWriteFailed(user_id)
        self.grants.append((user_id, tier.value))
        self.tiers[user_id] = tier.value

    async def retrieve_subscription(self, subscription_id):
        await asyncio.sleep(0)
        if subscription_id not in self.live:
            raise mock_stripe.error.StripeError(f"no such subscription {subscription_id}")
        return self.live[subscription_id]

    async def fetchrow(self, query, *args):
        await asyncio.sleep(0)  # let concurrent deliveries interleave here
        if "INSERT INTO stripe_webhook_events" in query:
            # Postgres checks and inserts under the unique index in one step.
            if args[0] in self.processed:
                return None
            self.processed.add(args[0])
            return {"event_id": args[0]}
        return None

    async def execute(self, query, *args):
        await asyncio.sleep(0)
        if "DELETE FROM stripe_webhook_events" in query:
            self.processed.discard(args[0])
        elif "INSERT INTO payments" in query:
            self.payments.append(args)
        elif "INSERT INTO payment_failures" in query:
            self.failures.append(args)
        elif "INSERT INTO stripe_subscriptions" in query:
            self.subscriptions[args[0]] = args[1]
        return "OK"

    def snapshot(self):
        return (
            dict(self.tiers),
            sorted(self.processed),
            list(self.payments),
            list(self.failures),
        )


async def _no_user(customer_id):
    return None


def _tier_for_price(price_id):
    return SimpleNamespace(value=_mapped(price_id.removeprefix("price_")))


def _run(billing, deliveries):
    """Run `deliveries(service)` against a fresh service backed by `billing`."""
    sync_module = _sync_module()
    stripe_service = importlib.import_module("src.payments.stripe_service").stripe_service
    with patch.object(sync_module, "get_quota_service", return_value=billing), patch.object(
        sync_module, "db_fetchrow", billing.fetchrow
    ), patch.object(sync_module, "db_execute", billing.execute), patch.object(
        stripe_service, "retrieve_subscription", billing.retrieve_subscription
    ), patch.object(stripe_service, "get_tier_for_price_id", _tier_for_price):
        service = sync_module.SubscriptionSyncService()
        service._use_db = True
        service._get_user_id_from_customer = _no_user
        return asyncio.run(deliveries(service))


def _deliver(events, billing):
    """Deliver each event in turn; a failed one yields the exception, as Stripe sees it."""
    unavailable = _sync_module().SubscriptionStateUnavailable

    async def run(service):
        results = []
        for e in events:
            try:
                results.append(await service.sync_webhook_event(dict(e)))
            except (unavailable, TierWriteFailed) as exc:
                results.append(exc)
        return results

    return _run(billing, run)


@st.composite
def webhook_events(draw, max_events=8):
    """Distinct webhook results (unique event ids) with arbitrary, possibly stale payloads."""
    count = draw(st.integers(min_value=1, max_value=max_events))
    events = []
    for i in range(count):
        user = draw(st.sampled_from(sorted(USERS)))
        events.append({
            "event_type": draw(event_types),
            "event_id": f"evt_{i}",
            "user_id": user,
            "customer_id": "cus_1",
            "subscription_id": USERS[user],
            "tier": draw(tier_values),
            "status": draw(statuses),
            "cancel_at_period_end": draw(st.booleans()),
            "amount_paid": draw(st.integers(min_value=0, max_value=10**7)),
            "attempt_count": draw(st.integers(min_value=1, max_value=4)),
        })
    return events


@st.composite
def live_state(draw):
    return {sub: draw(live_subscriptions(sub)) for sub in USERS.values()}


def _model_tiers(events, initial, live):
    """
    The tier each user should end on: a function of the set of event kinds and
    Stripe's live state only -- never of the payloads or the delivery order.
    """
    tiers = dict(initial)
    for user, subscription_id in USERS.items():
        kinds = {e["event_type"] for e in events if e["user_id"] == user}
        sub = live[subscription_id]
        tier = _mapped(sub.price_id.removeprefix("price_"))
        if sub.status in PAID:
            if kinds & SUB_EVENTS or (CHECKOUT in kinds and tier != "free"):
                tiers[user] = tier
        elif sub.status != "past_due" and kinds & SUB_EVENTS:
            tiers[user] = "free"
    return tiers


# ---------------------------------------------------------------------------
# Tier mapping and the status rules
# ---------------------------------------------------------------------------


@given(st.text())
def test_tier_mapping_is_total_and_only_yields_allowed_tiers(value):
    tier = _sync_module()._map_payments_tier_to_usage_tier(value)
    assert tier.value in ALLOWED_TIERS
    assert tier.value == (value if value in ALLOWED_TIERS else "free")


@settings(max_examples=60, deadline=None)
@given(
    live=live_subscriptions("sub_1"),
    payload_status=statuses,
    payload_tier=tier_values,
    event_type=st.sampled_from(sorted(SUB_EVENTS)),
    before=st.sampled_from(sorted(ALLOWED_TIERS)),
)
def test_subscription_events_grant_a_paid_tier_only_while_stripe_says_paying(
    live, payload_status, payload_tier, event_type, before
):
    billing = FakeBilling({"user-aaaaaaaa": before}, {"sub_1": live})
    [result] = _deliver(
        [{"event_type": event_type, "event_id": "evt_1", "user_id": "user-aaaaaaaa",
          "subscription_id": "sub_1", "tier": payload_tier, "status": payload_status}],
        billing,
    )

    after = billing.tiers["user-aaaaaaaa"]
    live_tier = _mapped(live.price_id.removeprefix("price_"))
    assert after in ALLOWED_TIERS
    assert result["synced"] is True
    if live.status in PAID:
        assert after == live_tier
    elif live.status == "past_due":
        assert after == before  # grace period: Stripe is still retrying
    else:
        assert after == "free"


@settings(max_examples=60, deadline=None)
@given(live=live_subscriptions("sub_1"), before=st.sampled_from(sorted(ALLOWED_TIERS)))
def test_checkout_grants_the_plan_only_for_an_active_or_trialing_subscription(live, before):
    billing = FakeBilling({"user-aaaaaaaa": before}, {"sub_1": live})
    _deliver(
        [{"event_type": CHECKOUT, "event_id": "evt_1", "user_id": "user-aaaaaaaa",
          "customer_id": "cus_1", "subscription_id": "sub_1"}],
        billing,
    )

    live_tier = _mapped(live.price_id.removeprefix("price_"))
    if live.status in PAID and live_tier != "free":
        assert billing.grants == [("user-aaaaaaaa", live_tier)]
    else:
        assert billing.grants == []  # checkout never takes a plan away either
        assert billing.tiers["user-aaaaaaaa"] == before


@settings(max_examples=60, deadline=None)
@given(events=webhook_events(), live=live_state(), before=st.sampled_from(sorted(ALLOWED_TIERS)))
def test_any_event_sequence_ends_where_stripe_says(events, live, before):
    initial = {user: before for user in USERS}
    billing = FakeBilling(initial, live)
    _deliver(events, billing)

    assert billing.tiers == _model_tiers(events, initial, live)
    assert set(billing.tiers.values()) <= ALLOWED_TIERS
    # Every event is recorded once, so a retry of any of them is recognised.
    assert billing.processed == {e["event_id"] for e in events}


@settings(max_examples=60, deadline=None)
@given(
    events=webhook_events(),
    live=live_state(),
    before=st.sampled_from(sorted(ALLOWED_TIERS)),
    data=st.data(),
)
def test_delivery_order_never_changes_the_outcome(events, live, before, data):
    """Stripe does not order webhooks: a late, older event must not re-grant a tier."""
    initial = {user: before for user in USERS}
    order = data.draw(st.permutations(events))

    in_order = FakeBilling(initial, live)
    _deliver(events, in_order)
    shuffled = FakeBilling(initial, live)
    _deliver(order, shuffled)

    assert shuffled.snapshot()[:2] == in_order.snapshot()[:2]
    assert shuffled.tiers == _model_tiers(events, initial, live)


@settings(max_examples=60, deadline=None)
@given(
    events=webhook_events(),
    live=live_state(),
    down=st.sampled_from(sorted(USERS.values())),
    before=st.sampled_from(sorted(ALLOWED_TIERS)),
)
def test_failed_stripe_lookup_writes_nothing_and_its_retry_catches_up(
    events, live, down, before
):
    initial = {user: before for user in USERS}
    unavailable = _sync_module().SubscriptionStateUnavailable
    needs_lookup = SUB_EVENTS | {CHECKOUT}

    outage = FakeBilling(initial, {k: v for k, v in live.items() if k != down})
    results = _deliver(events, outage)

    failed = [
        e for e, r in zip(events, results) if isinstance(r, unavailable)
    ]
    assert failed == [
        e for e in events
        if e["subscription_id"] == down and e["event_type"] in needs_lookup
    ]
    # A failed event is not recorded, so Stripe's retry is processed.
    assert outage.processed == {e["event_id"] for e in events} - {
        e["event_id"] for e in failed
    }
    # Nothing was granted or taken away for the subscription Stripe could not report.
    down_user = next(u for u, s in USERS.items() if s == down)
    assert all(user != down_user for user, _ in outage.grants)

    # Stripe recovers and redelivers the failed events.
    outage.live = dict(live)
    _deliver(failed, outage)
    uninterrupted = FakeBilling(initial, live)
    _deliver(events, uninterrupted)
    assert outage.tiers == uninterrupted.tiers == _model_tiers(events, initial, live)
    assert outage.processed == uninterrupted.processed


@settings(max_examples=60, deadline=None)
@given(
    events=webhook_events(),
    live=live_state(),
    stuck=st.sampled_from(sorted(USERS)),
    before=st.sampled_from(sorted(ALLOWED_TIERS)),
)
def test_failed_tier_write_is_never_acknowledged_and_its_retry_catches_up(
    events, live, stuck, before
):
    """
    set_user_tier used to log a database error and return, so the webhook
    answered 200 and Stripe never retried while the paying user stayed on free.
    """
    initial = {user: before for user in USERS}
    outage = FakeBilling(initial, live)
    outage.unwritable = {stuck}
    results = _deliver(events, outage)

    failed = [e for e, r in zip(events, results) if isinstance(r, TierWriteFailed)]
    # Every event whose tier write failed raised (the webhook answers 5xx) and
    # its claim was released, so Stripe's retry is processed.
    assert all(e["user_id"] == stuck for e in failed)
    assert outage.processed == {e["event_id"] for e in events} - {e["event_id"] for e in failed}
    # Every other event was acknowledged and applied.
    assert all(isinstance(r, dict) for e, r in zip(events, results) if e not in failed)
    assert outage.tiers[stuck] == before
    # The paying subscription is recorded even though its tier was not written,
    # so nightly reconciliation can find the user if every retry fails too.
    checkout_paid = [
        e for e in failed
        if e["event_type"] == CHECKOUT and live[e["subscription_id"]].status in PAID
    ]
    for e in checkout_paid:
        assert outage.subscriptions.get(e["subscription_id"]) == stuck

    # The database recovers and Stripe redelivers the failed events.
    outage.unwritable = set()
    _deliver(failed, outage)
    uninterrupted = FakeBilling(initial, live)
    _deliver(events, uninterrupted)
    assert outage.tiers == uninterrupted.tiers == _model_tiers(events, initial, live)
    assert outage.processed == {e["event_id"] for e in events}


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
@given(case=redelivered(), live=live_state(), before=st.sampled_from(sorted(ALLOWED_TIERS)))
def test_redelivered_events_change_nothing(case, live, before):
    events, order = case
    initial = {user: before for user in USERS}

    once_order = list(dict.fromkeys(order))  # first delivery of each event
    once = FakeBilling(initial, live)
    _deliver([events[i] for i in once_order], once)

    retried = FakeBilling(initial, live)
    results = _deliver([events[i] for i in order], retried)

    assert retried.snapshot() == once.snapshot()
    assert retried.grants == once.grants
    seen = set()
    for i, result in zip(order, results):
        if i in seen:
            assert result["synced"] is False
            assert result["reason"] == "duplicate_event"
        seen.add(i)


@settings(max_examples=60, deadline=None)
@given(events=webhook_events(), live=live_state(), repeats=st.integers(min_value=2, max_value=4))
def test_each_paid_invoice_is_recorded_exactly_once(events, live, repeats):
    billing = FakeBilling(live=live)
    _deliver(events * repeats, billing)

    paid = [e for e in events if e["event_type"] == INVOICE_PAID]
    failed = [e for e in events if e["event_type"] == WebhookEventType.INVOICE_PAYMENT_FAILED.value]
    assert len(billing.payments) == len(paid)
    assert len(billing.failures) == len(failed)
    # Recorded amounts are exactly what Stripe reported, never more.
    assert sorted(p[2] for p in billing.payments) == sorted(e["amount_paid"] for e in paid)


@settings(max_examples=60, deadline=None)
@given(
    event_type=st.sampled_from([INVOICE_PAID, CHECKOUT]),
    tier=st.sampled_from(["starter", "pro", "business"]),
    concurrent=st.integers(min_value=2, max_value=8),
    sequential=st.integers(min_value=0, max_value=3),
)
def test_concurrent_deliveries_record_one_payment_and_one_grant(
    event_type, tier, concurrent, sequential
):
    """
    Stripe may deliver one event to several workers at once. Checking for the
    event before inserting it let every concurrent delivery through; the claim
    is now the insert, so exactly one of them applies it.
    """
    event = {
        "event_type": event_type,
        "event_id": "evt_1",
        "user_id": "user-aaaaaaaa",
        "customer_id": "cus_1",
        "subscription_id": "sub_1",
        "amount_paid": 1900,
    }
    live = LiveSubscription(id="sub_1", status="active", price_id=f"price_{tier}")
    billing = FakeBilling({"user-aaaaaaaa": "free"}, {"sub_1": live})

    async def deliveries(service):
        burst = await asyncio.gather(
            *(service.sync_webhook_event(dict(event)) for _ in range(concurrent))
        )
        later = [await service.sync_webhook_event(dict(event)) for _ in range(sequential)]
        return burst + later

    results = _run(billing, deliveries)

    applied = [r for r in results if r.get("reason") != "duplicate_event"]
    assert len(applied) == 1
    assert billing.processed == {"evt_1"}
    if event_type == INVOICE_PAID:
        assert [p[2] for p in billing.payments] == [1900]
        assert billing.grants == []
    else:
        assert billing.payments == []
        assert billing.grants == [("user-aaaaaaaa", tier)]


# ---------------------------------------------------------------------------
# Reconciliation: the nightly safety net for missed webhooks
# ---------------------------------------------------------------------------


class _Subscription(dict):
    def __init__(self, status, price_id, id=None, current_period_end=None):
        super().__init__(items={"data": [{"price": {"id": price_id}}]})
        self.status = status
        if id is not None:
            self.id = id
            self.current_period_end = current_period_end


@st.composite
def reconcile_rows(draw):
    count = draw(st.integers(min_value=1, max_value=6))
    rows, stripe_subs = [], {}
    for i in range(count):
        customer_id = draw(st.sampled_from([f"cus_{i}", None]))
        rows.append({
            "user_id": f"user-{i:08d}",
            # Free rows are users the query finds by their recorded subscription.
            "tier": draw(st.sampled_from(sorted(ALLOWED_TIERS))),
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


def _reconcile(rows, stripe_subs, dry_run, unwritable=(), revoked=None):
    sync_module = _sync_module()
    stripe_service = importlib.import_module("src.payments.stripe_service").stripe_service
    billing = FakeBilling({r["user_id"]: r["tier"] for r in rows})
    billing.unwritable = set(unwritable)
    revoked = dict(revoked or {})  # subscription_id -> revoked_through

    def list_subscriptions(customer, status, limit):
        return SimpleNamespace(data=stripe_subs[customer])

    async def fetch(query, *args):
        if "revoked_through IS NOT NULL" in query:
            return [
                {"subscription_id": sub_id, "revoked_through": through}
                for sub_id, through in revoked.items()
            ]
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


paid_tiers = st.sampled_from(["starter", "pro", "business"])


@settings(max_examples=60, deadline=None)
@given(
    stored=st.sampled_from(sorted(ALLOWED_TIERS)),
    status=st.sampled_from(sorted(PAID)),
    live_tier=paid_tiers,
)
def test_reconciliation_repairs_a_paying_user_left_on_the_wrong_tier(stored, status, live_tier):
    """A paying user whose tier write was lost (often still on free) is put on their plan."""
    rows = [{"user_id": "user-00000000", "tier": stored, "customer_id": "cus_0",
             "subscription_id": "sub_0"}]
    stripe_subs = {"cus_0": [_Subscription(status, f"price_{live_tier}")]}
    summary, tiers = _reconcile(rows, stripe_subs, dry_run=False)

    assert tiers["user-00000000"] == live_tier
    assert summary["mismatches_found"] == summary["fixed"] == int(stored != live_tier)
    assert summary["errors"] == 0


@settings(max_examples=40, deadline=None)
@given(case=reconcile_rows(), data=st.data())
def test_reconciliation_counts_a_failed_tier_write_as_an_error_not_a_fix(case, data):
    rows, stripe_subs = case
    stuck = set(data.draw(st.lists(st.sampled_from([r["user_id"] for r in rows]), unique=True)))
    summary, tiers = _reconcile(rows, stripe_subs, dry_run=False, unwritable=stuck)
    clean_summary, clean_tiers = _reconcile(rows, stripe_subs, dry_run=False)

    for row in rows:
        user = row["user_id"]
        if user in stuck:
            assert tiers[user] == row["tier"]  # nothing written
        else:
            assert tiers[user] == clean_tiers[user]  # the others are still repaired
    failed_fixes = {
        d["user_id"] for d in clean_summary["details"] if d.get("applied") and d["user_id"] in stuck
    }
    assert summary["errors"] == len(failed_fixes)
    assert summary["fixed"] == clean_summary["fixed"] - len(failed_fixes)
