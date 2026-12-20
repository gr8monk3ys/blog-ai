"""
Property-based tests for refunds and lost disputes on subscription charges.

Policy: a full refund or a lost dispute of the charge that paid for the current
period ends paid access; a partial refund keeps it, and an open or won dispute
changes nothing. Stripe keeps reporting the subscription active (nothing here
cancels it), so the sync records the reversed period and every path that grants
a tier from Stripe's live state must treat that period as unpaid.

These drive SubscriptionSyncService against in-memory stand-ins for Postgres,
the quota service and Stripe (the same fakes as test_subscription_sync_properties,
plus live charges) and check:

- partial refunds never change the tier;
- a full refund or lost dispute of the current period ends paid access, and
  redelivering it, or any later event, changes nothing further;
- any interleaving of payment, refund, dispute and subscription events ends on a
  paid tier only when the current period is paid and not refunded or lost;
- a renewal paid by a newer invoice restores paid access;
- reconciliation never re-grants a revoked period;
- a recorded refund never exceeds the amount paid.
"""

import asyncio
import importlib
from unittest.mock import patch

from hypothesis import given, settings
from hypothesis import strategies as st

from src.types.payments import ChargeLink, LiveSubscription, WebhookEventType

from .stripe_mock import install_mock_stripe, mock_stripe
from .test_subscription_sync_properties import (
    ALLOWED_TIERS,
    PAID,
    STRIPE_STATUSES,
    FakeBilling,
    TierWriteFailed,
    _mapped,
    _reconcile,
    _run,
    _Subscription,
    _sync_module,
)

install_mock_stripe()

USER = "user-aaaaaaaa"
SUB = "sub_1"
CHECKOUT = WebhookEventType.CHECKOUT_COMPLETED.value
SUB_UPDATED = WebhookEventType.SUBSCRIPTION_UPDATED.value
SUB_EVENTS = {
    WebhookEventType.SUBSCRIPTION_CREATED.value,
    SUB_UPDATED,
    WebhookEventType.SUBSCRIPTION_DELETED.value,
}
INVOICE_PAID = WebhookEventType.INVOICE_PAID.value
REFUNDED = WebhookEventType.CHARGE_REFUNDED.value
DISPUTE_CLOSED = WebhookEventType.CHARGE_DISPUTE_CLOSED.value
DISPUTE_STATUSES = ["lost", "won", "warning_closed", "needs_response", "under_review"]

# The subscription's current period ends at CURRENT_END; ch_prev paid the period
# before it, ch_cur the current one, and ch_oneoff paid no subscription invoice.
PREV_END, CURRENT_END, NEXT_END = 1_000, 2_000, 3_000
INVOICE_OF = {"ch_prev": "in_prev", "ch_cur": "in_cur"}
PERIOD_END = {"in_prev": PREV_END, "in_cur": CURRENT_END}
CHARGES = ["ch_prev", "ch_cur", "ch_oneoff"]

paid_tiers = st.sampled_from(["starter", "pro", "business"])


class ChargeBilling(FakeBilling):
    """FakeBilling plus live charges, revoked periods and per-invoice payment rows."""

    def __init__(self, tiers, live, charges):
        super().__init__(tiers, live)
        self.charges = dict(charges)  # charge_id -> ChargeLink (None: paid no invoice)
        self.subscriptions = {SUB: USER}  # recorded at checkout
        self.revoked: dict = {}  # subscription_id -> (revoked_through, invoice_id)
        self.payment_rows: dict = {}  # invoice_id -> {"amount", "refunded", "status"}

    async def retrieve_charge_link(self, charge_id):
        await asyncio.sleep(0)
        if charge_id not in self.charges:
            raise mock_stripe.error.StripeError(f"no such charge {charge_id}")
        return self.charges[charge_id]

    async def fetchrow(self, query, *args):
        if "FROM stripe_subscriptions" in query:
            await asyncio.sleep(0)
            sub = args[0]
            if sub not in self.subscriptions and sub not in self.revoked:
                return None
            return {
                "user_id": self.subscriptions.get(sub),
                "revoked_through": self.revoked.get(sub, (None, None))[0],
            }
        return await super().fetchrow(query, *args)

    async def execute(self, query, *args):
        """The statements' ON CONFLICT semantics, as Postgres applies them."""
        if "INSERT INTO stripe_subscriptions" in query and "revoked_through" in query:
            await asyncio.sleep(0)
            sub, user, _customer, _status, through, invoice_id = args
            self.subscriptions.setdefault(sub, user)
            old = self.revoked.get(sub)
            if old is None or through >= old[0]:
                self.revoked[sub] = (through, invoice_id)
            return "OK"
        if "INSERT INTO payments" in query:
            await asyncio.sleep(0)
            if "refunded_cents" in query:
                _user, _sub, amount, invoice_id, refunded, status = args
                excluded = min(refunded, amount)
                row = self.payment_rows.get(invoice_id)
                if row is None:
                    self.payment_rows[invoice_id] = {
                        "amount": amount, "refunded": excluded, "status": status,
                    }
                else:
                    row["refunded"] = min(row["amount"], max(row["refunded"], excluded))
                    if status == "dispute_lost":
                        row["status"] = "dispute_lost"
            else:
                _user, _sub, amount, invoice_id = args
                self.payment_rows.setdefault(
                    invoice_id, {"amount": amount, "refunded": 0, "status": "paid"}
                )
            return "OK"
        return await super().execute(query, *args)

    def snapshot(self):
        return (
            dict(self.tiers),
            sorted(self.processed),
            {k: dict(v) for k, v in self.payment_rows.items()},
            dict(self.revoked),
        )


def _deliver(events, billing):
    """Deliver each event in turn; a failed one yields the exception, as Stripe sees it."""
    unavailable = _sync_module().SubscriptionStateUnavailable

    async def run(service):
        # Looked up here, after _run installed the Stripe mock (which may
        # rebuild the service singleton the first time).
        stripe_service = importlib.import_module("src.payments.stripe_service").stripe_service
        results = []
        with patch.object(stripe_service, "retrieve_charge_link", billing.retrieve_charge_link):
            for e in events:
                try:
                    results.append(await service.sync_webhook_event(dict(e)))
                except (unavailable, TierWriteFailed) as exc:
                    results.append(exc)
        return results

    return _run(billing, run)


@st.composite
def charge_links(draw):
    """Live state of ch_prev and ch_cur: unrefunded, partially or fully refunded."""
    links = {"ch_oneoff": None}
    for charge_id, invoice_id in INVOICE_OF.items():
        amount = draw(st.integers(min_value=100, max_value=100_000))
        kind = draw(st.sampled_from(["none", "partial", "full", "full_unflagged"]))
        refunded_amount = {
            "none": 0,
            "partial": draw(st.integers(min_value=1, max_value=amount - 1)),
            "full": amount,
            "full_unflagged": amount,  # several partial refunds that add up
        }[kind]
        links[charge_id] = ChargeLink(
            charge_id=charge_id,
            amount=amount,
            amount_refunded=refunded_amount,
            refunded=kind == "full",
            invoice_id=invoice_id,
            subscription_id=SUB,
            customer_id="cus_1",
            invoice_amount_paid=amount,
            period_end=PERIOD_END[invoice_id],
        )
    return links


@st.composite
def live_subscription(draw, status=None):
    return LiveSubscription(
        id=SUB,
        status=status or draw(st.sampled_from(STRIPE_STATUSES)),
        price_id=f"price_{draw(paid_tiers)}",
        current_period_end=CURRENT_END,
    )


@st.composite
def billing_events(draw, max_events=10):
    """Distinct events about one subscription: lifecycle, payments, refunds, disputes."""
    count = draw(st.integers(min_value=1, max_value=max_events))
    events = []
    for i in range(count):
        kind = draw(st.sampled_from(
            [CHECKOUT, SUB_UPDATED, INVOICE_PAID, REFUNDED, DISPUTE_CLOSED]
        ))
        event = {"event_type": kind, "event_id": f"evt_{i}"}
        if kind in (CHECKOUT, SUB_UPDATED):
            event.update(user_id=USER, customer_id="cus_1", subscription_id=SUB)
        elif kind == INVOICE_PAID:
            invoice_id = draw(st.sampled_from(sorted(PERIOD_END)))
            event.update(
                user_id=USER, customer_id="cus_1", subscription_id=SUB,
                invoice_id=invoice_id, amount_paid=draw(st.integers(100, 100_000)),
            )
        else:
            event.update(charge_id=draw(st.sampled_from(CHARGES)), customer_id="cus_1")
            if kind == DISPUTE_CLOSED:
                event["dispute_status"] = draw(st.sampled_from(DISPUTE_STATUSES))
        events.append(event)
    return events


def _reverses_current_period(event, charges):
    """A full refund or lost dispute of the charge that paid the current period."""
    if event.get("charge_id") != "ch_cur":
        return False
    if event["event_type"] == REFUNDED:
        return charges["ch_cur"].fully_refunded
    return event["event_type"] == DISPUTE_CLOSED and event.get("dispute_status") == "lost"


def _model_tier(events, before, live, charges):
    """Where the user's tier must end: a function of the event set and Stripe's state."""
    if any(_reverses_current_period(e, charges) for e in events):
        return "free"
    kinds = {e["event_type"] for e in events}
    tier = _mapped(live.price_id.removeprefix("price_"))
    if live.status in PAID:
        if SUB_UPDATED in kinds or CHECKOUT in kinds:
            return tier
    elif live.status != "past_due" and SUB_UPDATED in kinds:
        return "free"
    return before


# ---------------------------------------------------------------------------
# The policy, one event at a time
# ---------------------------------------------------------------------------


@settings(max_examples=60, deadline=None)
@given(
    live=live_subscription(status="active"),
    charges=charge_links(),
    charge_id=st.sampled_from(CHARGES),
    dispute_status=st.sampled_from(DISPUTE_STATUSES),
    before=st.sampled_from(sorted(ALLOWED_TIERS)),
)
def test_partial_refunds_and_unlost_disputes_never_change_the_tier(
    live, charges, charge_id, dispute_status, before
):
    events = [{"event_type": REFUNDED, "event_id": "evt_r", "charge_id": charge_id}]
    if dispute_status != "lost":
        events.append({
            "event_type": DISPUTE_CLOSED, "event_id": "evt_d",
            "charge_id": charge_id, "dispute_status": dispute_status,
        })
    link = charges[charge_id]
    if link is not None and link.fully_refunded:
        charges[charge_id] = link.model_copy(update={"refunded": False, "amount_refunded": 0})
    billing = ChargeBilling({USER: before}, {SUB: live}, charges)

    results = _deliver(events, billing)

    assert billing.tiers[USER] == before
    assert billing.grants == []
    assert billing.revoked == {}
    assert all(isinstance(r, dict) for r in results)  # acknowledged, so Stripe stops retrying


@settings(max_examples=60, deadline=None)
@given(
    live=live_subscription(),
    charges=charge_links(),
    lost_dispute=st.booleans(),
    before=st.sampled_from(sorted(ALLOWED_TIERS)),
    redeliveries=st.integers(min_value=1, max_value=4),
)
def test_full_refund_or_lost_dispute_of_the_current_period_ends_paid_access(
    live, charges, lost_dispute, before, redeliveries
):
    if lost_dispute:
        reversal = {
            "event_type": DISPUTE_CLOSED, "event_id": "evt_x",
            "charge_id": "ch_cur", "dispute_status": "lost",
        }
    else:
        charges["ch_cur"] = charges["ch_cur"].model_copy(
            update={"refunded": True, "amount_refunded": charges["ch_cur"].amount}
        )
        reversal = {"event_type": REFUNDED, "event_id": "evt_x", "charge_id": "ch_cur"}
    billing = ChargeBilling({USER: before}, {SUB: live}, charges)

    [result] = _deliver([reversal], billing)
    assert result["action"] == "paid_access_revoked"
    assert billing.tiers[USER] == "free"
    assert billing.revoked == {SUB: (CURRENT_END, "in_cur")}
    after_first = billing.snapshot()
    grants = list(billing.grants)

    # Stripe redelivers it; then the subscription's own events (still "active"
    # in Stripe) and a checkout arrive. None of them re-grants the period.
    later = [reversal] * redeliveries + [
        {"event_type": SUB_UPDATED, "event_id": "evt_u", "user_id": USER,
         "customer_id": "cus_1", "subscription_id": SUB},
        {"event_type": CHECKOUT, "event_id": "evt_c", "user_id": USER,
         "customer_id": "cus_1", "subscription_id": SUB},
    ]
    results = _deliver(later, billing)

    assert all(r["reason"] == "duplicate_event" for r in results[:redeliveries])
    assert billing.tiers[USER] == "free"
    assert billing.snapshot()[2:] == after_first[2:]  # payments and revocation unchanged
    assert {tier for _, tier in billing.grants[len(grants):]} <= {"free"}


@settings(max_examples=60, deadline=None)
@given(
    charges=charge_links(),
    tier=paid_tiers,
    lost_dispute=st.booleans(),
    status=st.sampled_from(sorted(PAID)),
)
def test_a_renewal_paid_by_a_newer_invoice_restores_paid_access(
    charges, tier, lost_dispute, status
):
    live = LiveSubscription(
        id=SUB, status=status, price_id=f"price_{tier}", current_period_end=CURRENT_END
    )
    charges["ch_cur"] = charges["ch_cur"].model_copy(
        update={"refunded": True, "amount_refunded": charges["ch_cur"].amount}
    )
    reversal = (
        {"event_type": DISPUTE_CLOSED, "event_id": "evt_x", "charge_id": "ch_cur",
         "dispute_status": "lost"}
        if lost_dispute
        else {"event_type": REFUNDED, "event_id": "evt_x", "charge_id": "ch_cur"}
    )
    billing = ChargeBilling({USER: tier}, {SUB: live}, charges)
    _deliver([reversal], billing)
    assert billing.tiers[USER] == "free"

    # Stripe renews the subscription: a newer invoice pays the next period.
    billing.live[SUB] = live.model_copy(update={"current_period_end": NEXT_END})
    _deliver(
        [{"event_type": SUB_UPDATED, "event_id": "evt_renewal", "user_id": USER,
          "customer_id": "cus_1", "subscription_id": SUB}],
        billing,
    )
    assert billing.tiers[USER] == tier


@settings(max_examples=60, deadline=None)
@given(live=live_subscription(), charges=charge_links(), before=st.sampled_from(sorted(ALLOWED_TIERS)))
def test_reversing_an_earlier_period_leaves_current_access_alone(live, charges, before):
    charges["ch_prev"] = charges["ch_prev"].model_copy(
        update={"refunded": True, "amount_refunded": charges["ch_prev"].amount}
    )
    billing = ChargeBilling({USER: before}, {SUB: live}, charges)

    results = _deliver(
        [{"event_type": REFUNDED, "event_id": "evt_r", "charge_id": "ch_prev"},
         {"event_type": DISPUTE_CLOSED, "event_id": "evt_d", "charge_id": "ch_prev",
          "dispute_status": "lost"}],
        billing,
    )

    assert [r["action"] for r in results] == ["earlier_period_reversed"] * 2
    assert billing.tiers[USER] == before
    assert billing.grants == []


@settings(max_examples=40, deadline=None)
@given(live=live_subscription(), before=st.sampled_from(sorted(ALLOWED_TIERS)),
       dispute=st.booleans())
def test_an_unlinkable_charge_is_acknowledged_and_changes_nothing(live, before, dispute):
    event = (
        {"event_type": DISPUTE_CLOSED, "event_id": "evt_1", "charge_id": "ch_oneoff",
         "dispute_status": "lost"}
        if dispute
        else {"event_type": REFUNDED, "event_id": "evt_1", "charge_id": "ch_oneoff"}
    )
    no_charge_id = {**event, "event_id": "evt_2", "charge_id": None}
    # A charge whose subscription has no known user is acknowledged too.
    orphan = ChargeLink(
        charge_id="ch_orphan", amount=500, amount_refunded=500, refunded=True,
        invoice_id="in_orphan", subscription_id="sub_orphan", customer_id="cus_x",
        invoice_amount_paid=500, period_end=CURRENT_END,
    )
    no_user = {**event, "event_id": "evt_3", "charge_id": "ch_orphan"}
    billing = ChargeBilling({USER: before}, {SUB: live, "sub_orphan": live}, {
        "ch_oneoff": None, "ch_orphan": orphan,
    })

    results = _deliver([event, no_charge_id, no_user], billing)

    assert [r["reason"] for r in results] == ["charge_not_linked", "charge_not_linked", "no_user_id"]
    assert billing.tiers == {USER: before}
    assert billing.grants == [] and billing.revoked == {} and billing.payment_rows == {}
    assert billing.processed == {"evt_1", "evt_2", "evt_3"}


@settings(max_examples=40, deadline=None)
@given(live=live_subscription(), charges=charge_links(), before=st.sampled_from(sorted(ALLOWED_TIERS)))
def test_a_failed_charge_lookup_writes_nothing_and_its_retry_is_processed(live, charges, before):
    charges["ch_cur"] = charges["ch_cur"].model_copy(
        update={"refunded": True, "amount_refunded": charges["ch_cur"].amount}
    )
    event = {"event_type": REFUNDED, "event_id": "evt_1", "charge_id": "ch_cur"}
    billing = ChargeBilling({USER: before}, {SUB: live}, {})

    [result] = _deliver([event], billing)

    assert isinstance(result, _sync_module().ChargeStateUnavailable)  # the webhook answers 503
    assert billing.snapshot()[0] == {USER: before}
    assert billing.processed == set() and billing.revoked == {} and billing.payment_rows == {}

    billing.charges = charges  # Stripe recovers and redelivers it
    _deliver([event], billing)
    assert billing.tiers[USER] == "free"


# ---------------------------------------------------------------------------
# Any interleaving
# ---------------------------------------------------------------------------


@settings(max_examples=80, deadline=None)
@given(
    events=billing_events(),
    live=live_subscription(),
    charges=charge_links(),
    before=st.sampled_from(sorted(ALLOWED_TIERS)),
    data=st.data(),
)
def test_any_interleaving_ends_paid_only_when_the_current_period_is_paid_and_kept(
    events, live, charges, before, data
):
    # invoice.paid reports what the invoice's charge paid, as Stripe does.
    paid_by = {invoice_id: charge_id for charge_id, invoice_id in INVOICE_OF.items()}
    events = [
        {**e, "amount_paid": charges[paid_by[e["invoice_id"]]].invoice_amount_paid}
        if e["event_type"] == INVOICE_PAID else e
        for e in events
    ]
    order = data.draw(st.permutations(events))
    extras = data.draw(st.lists(st.sampled_from(events), max_size=len(events)))
    redelivered = data.draw(st.permutations(order + extras))

    in_order = ChargeBilling({USER: before}, {SUB: live}, charges)
    _deliver(events, in_order)
    shuffled = ChargeBilling({USER: before}, {SUB: live}, charges)
    _deliver(redelivered, shuffled)

    expected = _model_tier(events, before, live, charges)
    assert in_order.tiers[USER] == shuffled.tiers[USER] == expected
    assert in_order.snapshot() == shuffled.snapshot()

    # Paid at the end only for a paying, unreversed current period (or a tier
    # no event touched).
    reversed_current = any(_reverses_current_period(e, charges) for e in events)
    if shuffled.tiers[USER] != "free":
        assert not reversed_current
        assert live.status in PAID or shuffled.tiers[USER] == before

    # Recorded refunds: what Stripe holds for the charge, never more than was paid.
    for charge_id, invoice_id in INVOICE_OF.items():
        row = shuffled.payment_rows.get(invoice_id)
        if row is None:
            continue
        assert 0 <= row["refunded"] <= row["amount"]
        reversal_seen = any(
            e.get("charge_id") == charge_id
            and (e["event_type"] == REFUNDED or e.get("dispute_status") == "lost")
            for e in events
        )
        link = charges[charge_id]
        if reversal_seen:
            assert row["refunded"] == min(link.amount_refunded, row["amount"])
            assert row["status"] == (
                "dispute_lost"
                if any(e.get("charge_id") == charge_id and e.get("dispute_status") == "lost"
                       for e in events)
                else "paid"
            )
        else:
            assert row["refunded"] == 0


@settings(max_examples=60, deadline=None)
@given(
    amount=st.integers(min_value=1, max_value=10**6),
    refunds=st.lists(st.integers(min_value=0, max_value=2 * 10**6), min_size=1, max_size=6),
    paid_first=st.booleans(),
)
def test_a_recorded_refund_never_exceeds_the_amount_paid(amount, refunds, paid_first):
    """Each charge.refunded delivery carries the cumulative refunded amount, in any order."""
    live = LiveSubscription(id=SUB, status="active", price_id="price_pro",
                            current_period_end=CURRENT_END)
    billing = ChargeBilling({USER: "pro"}, {SUB: live}, {})
    events = []
    if paid_first:
        events.append({"event_type": INVOICE_PAID, "event_id": "evt_paid", "user_id": USER,
                       "subscription_id": SUB, "invoice_id": "in_cur", "amount_paid": amount})
    for i, refunded in enumerate(refunds):
        billing.charges[f"ch_{i}"] = ChargeLink(
            charge_id=f"ch_{i}", amount=amount, amount_refunded=refunded,
            refunded=False, invoice_id="in_cur", subscription_id=SUB,
            customer_id="cus_1", invoice_amount_paid=amount, period_end=CURRENT_END,
        )
        events.append({"event_type": REFUNDED, "event_id": f"evt_{i}", "charge_id": f"ch_{i}"})
    if not paid_first:
        events.append({"event_type": INVOICE_PAID, "event_id": "evt_paid", "user_id": USER,
                       "subscription_id": SUB, "invoice_id": "in_cur", "amount_paid": amount})

    _deliver(events, billing)

    row = billing.payment_rows["in_cur"]
    assert row["amount"] == amount
    assert row["refunded"] == min(amount, max(refunds))
    assert len(billing.payment_rows) == 1  # one row per invoice, whichever event came first


# ---------------------------------------------------------------------------
# Reconciliation
# ---------------------------------------------------------------------------


@settings(max_examples=60, deadline=None)
@given(
    stored=st.sampled_from(sorted(ALLOWED_TIERS)),
    status=st.sampled_from(STRIPE_STATUSES),
    live_tier=paid_tiers,
    period_end=st.integers(min_value=1, max_value=4_000_000_000),
    revoked_through=st.none() | st.integers(min_value=1, max_value=4_000_000_000),
)
def test_reconciliation_never_regrants_a_revoked_period(
    stored, status, live_tier, period_end, revoked_through
):
    rows = [{"user_id": "user-00000000", "tier": stored, "customer_id": "cus_0",
             "subscription_id": "sub_0"}]
    stripe_subs = {"cus_0": [_Subscription(status, f"price_{live_tier}", "sub_0", period_end)]}
    revoked = {} if revoked_through is None else {"sub_0": revoked_through}

    summary, tiers = _reconcile(rows, stripe_subs, dry_run=False, revoked=revoked)

    is_revoked = revoked_through is not None and period_end <= revoked_through
    if status in PAID:
        expected = "free" if is_revoked else live_tier
    elif status == "past_due":
        expected = stored
    else:
        expected = "free"
    assert tiers["user-00000000"] == expected
    assert summary["errors"] == 0


@given(
    revoked_through=st.none() | st.integers(),
    current_period_end=st.none() | st.integers(),
)
def test_a_period_is_revoked_exactly_while_it_ends_by_the_revoked_one(
    revoked_through, current_period_end
):
    revoked = _sync_module().period_is_revoked(revoked_through, current_period_end)
    assert revoked == (
        revoked_through is not None
        and current_period_end is not None
        and current_period_end <= revoked_through
    )


@given(
    amount=st.integers(min_value=0, max_value=10**6),
    refunded_amount=st.integers(min_value=0, max_value=2 * 10**6),
    flag=st.booleans(),
)
def test_full_refund_means_the_flag_or_the_whole_amount(amount, refunded_amount, flag):
    link = ChargeLink(
        charge_id="ch", amount=amount, amount_refunded=refunded_amount, refunded=flag,
        invoice_id="in", subscription_id="sub",
    )
    assert link.fully_refunded == (flag or (amount > 0 and refunded_amount >= amount))


def test_charge_unavailable_is_the_subscription_unavailable_the_route_answers_503_for():
    module = _sync_module()
    error = module.ChargeStateUnavailable("ch_1")
    assert isinstance(error, module.SubscriptionStateUnavailable)
    assert "charge ch_1" in str(error)

