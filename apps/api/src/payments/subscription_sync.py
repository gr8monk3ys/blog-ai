"""
Subscription sync service for synchronizing Stripe webhook events to Postgres.

This module bridges Stripe payment events to database state:
- Checkout completed -> Activate the tier if Stripe says the subscription is paying
- Subscription created/updated/deleted -> Apply the subscription's live state
  (retrieved from Stripe, not the event payload, since events arrive out of order)
- Invoice payment failed -> Flag account with grace period
- Charge fully refunded, or a dispute on it lost -> End paid access for the
  period that charge paid for (see "Revoked periods" below); a partial refund
  only records the refunded amount

Revoked periods: a full refund or a lost dispute does not cancel the Stripe
subscription (nothing here writes to Stripe), so Stripe still reports it
active. The service period the reversed invoice paid for is recorded as
stripe_subscriptions.revoked_through, and while the subscription's current
period ends on or before it, every path that grants a tier from Stripe's live
state (subscription events, checkout, reconciliation) grants FREE instead. A
renewal paid by a newer invoice moves the current period past it, and paid
access returns. This needs the database: without it the revocation is applied
once and not remembered.

IMPORTANT: All sync operations are idempotent. Each event_id is claimed by an
insert under a unique constraint before it is applied, so duplicate or
concurrent deliveries of one event are applied once.
"""

import asyncio
import logging
import time
from typing import Any, Optional

from src.payments.first_customer import notify_first_paid_subscription
from src.types.payments import (
    PAID_SUBSCRIPTION_STATUSES,
    ChargeLink,
    LiveSubscription,
    WebhookEventType,
)
from src.types.usage import SubscriptionTier as UsageTier
from src.usage.quota_service import get_quota_service
from src.db import execute as db_execute, fetch as db_fetch, fetchrow as db_fetchrow, is_database_configured

logger = logging.getLogger(__name__)

# Stripe subscription statuses that pay for the subscription's tier. past_due
# keeps the current tier while Stripe retries; every other status (incomplete,
# incomplete_expired, canceled, unpaid, paused, or one Stripe adds later) is FREE.
PAID_STATUSES = PAID_SUBSCRIPTION_STATUSES

# Events whose payload is replaced by the subscription's live state before they
# are applied: Stripe does not deliver webhooks in order, so a late older event
# would otherwise re-grant (or take away) a tier.
LIVE_STATE_EVENTS = frozenset({
    WebhookEventType.SUBSCRIPTION_CREATED.value,
    WebhookEventType.SUBSCRIPTION_UPDATED.value,
    WebhookEventType.SUBSCRIPTION_DELETED.value,
})

# Events about a charge, linked to a user through the invoice and subscription
# the charge paid rather than through the payload's metadata.
CHARGE_EVENTS = frozenset({
    WebhookEventType.CHARGE_REFUNDED.value,
    WebhookEventType.CHARGE_DISPUTE_CLOSED.value,
})


def period_is_revoked(
    revoked_through: Optional[int], current_period_end: Optional[int]
) -> bool:
    """
    True while a subscription's current period is one whose payment was
    refunded in full or lost to a dispute.

    Both are Unix seconds. revoked_through is the end of the latest service
    period a reversed invoice paid for; a renewal moves current_period_end past
    it, which ends the revocation. Unknown either way means not revoked.
    """
    return (
        revoked_through is not None
        and current_period_end is not None
        and current_period_end <= revoked_through
    )


class SubscriptionStateUnavailable(Exception):
    """
    Stripe could not be asked for a subscription's live state.

    Raised before anything is written, so the webhook can fail and Stripe
    retry it; the event is not recorded as processed.
    """

    def __init__(self, subscription_id: str, kind: str = "subscription"):
        super().__init__(f"Could not retrieve {kind} {subscription_id} from Stripe")
        self.subscription_id = subscription_id


class ChargeStateUnavailable(SubscriptionStateUnavailable):
    """Stripe could not be asked about a refunded or disputed charge."""

    def __init__(self, charge_id: str):
        super().__init__(charge_id, kind="charge")
        self.charge_id = charge_id


def _map_payments_tier_to_usage_tier(tier_value: str) -> UsageTier:
    """
    Map a tier string value to the usage SubscriptionTier enum.

    Both enums have identical values, but are separate types.
    """
    try:
        return UsageTier(tier_value)
    except ValueError:
        logger.warning(f"Unknown tier value '{tier_value}', defaulting to FREE")
        return UsageTier.FREE


class SubscriptionSyncService:
    """
    Service for syncing Stripe subscription events to the database.

    Handles all webhook events that affect user subscription state.
    All operations are idempotent -- duplicate event IDs are safely skipped.
    """

    def __init__(self):
        """Initialize the sync service."""
        self._use_db = is_database_configured()
        if self._use_db:
            logger.info("Subscription sync service initialized with Postgres")
        else:
            logger.info("DATABASE_URL not configured - subscription sync will be limited")

    async def _claim_event(self, event_id: Optional[str], event_type: Optional[str]) -> bool:
        """
        Claim a Stripe event for processing; True when this delivery won.

        The claim is the insert itself (event_id is UNIQUE), so two concurrent
        deliveries of one event cannot both pass a check before either records
        it. A database error raises: processing without the claim could apply
        a payment twice, so the webhook fails and Stripe retries it.
        """
        if not self._use_db or not event_id:
            return True

        row = await db_fetchrow(
            """
            INSERT INTO stripe_webhook_events (
                event_id, event_type, processed_at, created_at
            ) VALUES ($1, $2, NOW(), NOW())
            ON CONFLICT (event_id) DO NOTHING
            RETURNING event_id
            """,
            event_id,
            event_type or "unknown",
        )
        return row is not None

    async def _release_event(self, event_id: Optional[str]) -> None:
        """Drop a claim whose processing failed, so Stripe's retry is processed."""
        if not self._use_db or not event_id:
            return
        try:
            await db_execute(
                "DELETE FROM stripe_webhook_events WHERE event_id = $1", event_id
            )
        except Exception as e:
            logger.error(f"Failed to release webhook event claim {event_id}: {e}")

    async def _record_processed_event(
        self,
        event_id: Optional[str],
        user_id: Optional[str],
        customer_id: Optional[str],
        subscription_id: Optional[str],
        sync_result: dict,
    ) -> None:
        """Fill in the claimed event's audit columns once it has been processed."""
        if not self._use_db or not event_id:
            return

        try:
            import json

            await db_execute(
                """
                UPDATE stripe_webhook_events
                SET user_id = $2,
                    customer_id = $3,
                    subscription_id = $4,
                    sync_result = $5,
                    processed_at = NOW()
                WHERE event_id = $1
                """,
                event_id,
                user_id,
                customer_id,
                subscription_id,
                json.dumps(sync_result),
            )
        except Exception as e:
            # Non-fatal: the claim row already makes the event a duplicate.
            logger.warning(f"Failed to record webhook event {event_id}: {e}")

    async def _retrieve_live_subscription(self, subscription_id: str) -> LiveSubscription:
        """The subscription as Stripe holds it now; raises SubscriptionStateUnavailable."""
        from src.payments.stripe_service import stripe_service

        try:
            return await stripe_service.retrieve_subscription(subscription_id)
        except Exception as e:
            raise SubscriptionStateUnavailable(subscription_id) from e

    async def _subscription_row(self, subscription_id: str) -> Optional[dict]:
        """The recorded subscription's user and revoked_through (Unix seconds), if any."""
        if not self._use_db:
            return None
        row = await db_fetchrow(
            """
            SELECT user_id,
                   EXTRACT(EPOCH FROM revoked_through)::bigint AS revoked_through
            FROM stripe_subscriptions
            WHERE subscription_id = $1
            """,
            subscription_id,
        )
        return dict(row) if row else None

    async def _is_revoked(self, live: LiveSubscription) -> bool:
        """
        Whether the subscription's current period was refunded or lost to a dispute.

        A database error raises: granting without the check could hand back a
        revoked period, so the webhook fails and Stripe retries it.
        """
        row = await self._subscription_row(live.id) or {}
        revoked = period_is_revoked(row.get("revoked_through"), live.current_period_end)
        if revoked:
            logger.info(
                f"Subscription {live.id} is '{live.status}' in Stripe but its current "
                f"period was refunded or lost to a dispute - applying FREE"
            )
        return revoked

    async def _with_live_state(self, webhook_result: dict) -> dict:
        """The webhook result with status, tier and cancellation taken from Stripe now."""
        from src.payments.stripe_service import stripe_service

        live = await self._retrieve_live_subscription(webhook_result["subscription_id"])
        tier = stripe_service.get_tier_for_price_id(live.price_id or "").value
        if await self._is_revoked(live):
            tier = UsageTier.FREE.value
        return {
            **webhook_result,
            "status": live.status,
            "tier": tier,
            "cancel_at_period_end": live.cancel_at_period_end,
        }

    async def sync_webhook_event(self, webhook_result: dict) -> dict:
        """
        Sync a Stripe webhook event to the database.

        Args:
            webhook_result: Result dict from stripe_service.handle_webhook()

        Returns:
            Dict with sync status and details.

        Raises:
            SubscriptionStateUnavailable: Stripe could not be asked for the
                subscription's live state. Nothing was written and the event is
                not recorded, so the caller should fail the webhook and let
                Stripe retry it.
        """
        event_type = webhook_result.get("event_type")
        event_id = webhook_result.get("event_id")

        if not await self._claim_event(event_id, event_type):
            logger.info(
                f"Skipping duplicate webhook event {event_id} ({event_type})"
            )
            return {
                "synced": False,
                "reason": "duplicate_event",
                "event_type": event_type,
                "event_id": event_id,
            }

        try:
            sync_result, user_id = await self._process_event(webhook_result)
        except BaseException:
            await self._release_event(event_id)
            raise

        await self._record_processed_event(
            event_id,
            user_id,
            webhook_result.get("customer_id"),
            webhook_result.get("subscription_id"),
            sync_result,
        )

        if event_type == WebhookEventType.CHECKOUT_COMPLETED.value and user_id:
            await self._notify_if_first_paid_subscription(user_id, webhook_result, sync_result)

        return sync_result

    async def _process_event(self, webhook_result: dict) -> tuple[dict, Optional[str]]:
        """Apply one claimed event; returns the sync result and the user it was for."""
        event_type = webhook_result.get("event_type")
        user_id = webhook_result.get("user_id")

        if event_type in CHARGE_EVENTS:
            # The user is the one the charge's subscription belongs to.
            return await self._handle_charge_reversal(webhook_result)

        if not user_id:
            # Try to look up user_id from customer_id if not in metadata
            customer_id = webhook_result.get("customer_id")
            if customer_id:
                user_id = await self._get_user_id_from_customer(customer_id)

            if not user_id:
                logger.warning(
                    f"Cannot sync webhook {event_type}: no user_id found "
                    f"(customer_id: {webhook_result.get('customer_id')})"
                )
                # Recorded like any other event so it is not retried indefinitely.
                return {
                    "synced": False,
                    "reason": "no_user_id",
                    "event_type": event_type,
                }, None

        if event_type in LIVE_STATE_EVENTS:
            if not webhook_result.get("subscription_id"):
                return {
                    "synced": False,
                    "reason": "no_subscription_id",
                    "event_type": event_type,
                }, user_id
            # Out-of-order delivery: apply what Stripe holds now, not the payload.
            webhook_result = await self._with_live_state(webhook_result)

        # Route to appropriate handler
        if event_type == WebhookEventType.CHECKOUT_COMPLETED.value:
            sync_result = await self._handle_checkout_completed(user_id, webhook_result)

        elif event_type == WebhookEventType.SUBSCRIPTION_CREATED.value:
            sync_result = await self._handle_subscription_created(user_id, webhook_result)

        elif event_type == WebhookEventType.SUBSCRIPTION_UPDATED.value:
            sync_result = await self._handle_subscription_updated(user_id, webhook_result)

        elif event_type == WebhookEventType.SUBSCRIPTION_DELETED.value:
            sync_result = await self._handle_subscription_deleted(user_id, webhook_result)

        elif event_type == WebhookEventType.INVOICE_PAID.value:
            sync_result = await self._handle_invoice_paid(user_id, webhook_result)

        elif event_type == WebhookEventType.INVOICE_PAYMENT_FAILED.value:
            sync_result = await self._handle_invoice_payment_failed(user_id, webhook_result)

        else:
            logger.debug(f"Unhandled webhook event type: {event_type}")
            sync_result = {
                "synced": False,
                "reason": "unhandled_event_type",
                "event_type": event_type,
            }

        return sync_result, user_id

    async def _notify_if_first_paid_subscription(
        self, user_id: str, webhook_result: dict, sync_result: dict
    ) -> None:
        """
        Thank-you email and Customers sheet row for a user's first paid subscription.

        Renewals (invoice.paid) and plan changes (subscription.updated) never get
        here. A replayed event is stopped earlier by the event_id check. A user
        with an earlier recorded checkout already had their first subscription.
        Without a database there is no history to check, so nothing is sent.
        Courtesy side effect: awaited so it finishes inside the request, and it
        never raises or changes the webhook result.
        """
        try:
            if (
                webhook_result.get("mode") != "subscription"
                or webhook_result.get("payment_status") != "paid"
                or not self._use_db
            ):
                return
            earlier = await db_fetchrow(
                """
                SELECT 1 FROM stripe_webhook_events
                WHERE event_type = 'checkout.session.completed'
                  AND user_id = $1 AND event_id <> $2
                LIMIT 1
                """,
                user_id,
                webhook_result.get("event_id") or "",
            )
            if earlier is not None:
                return
            await notify_first_paid_subscription(webhook_result, sync_result.get("tier") or "")
        except Exception as e:
            logger.warning(f"First paid subscription notification failed: {e}")

    async def reconcile_subscriptions(
        self,
        skip_manual_overrides: bool = True,
        dry_run: bool = False,
    ) -> dict:
        """
        Compare Stripe subscription status with database tiers.

        Queries every user with a paid tier or a recorded Stripe subscription,
        looks up their Stripe subscription, and downgrades or corrects any
        mismatches (e.g. a cancelled subscription still showing as Pro because
        a webhook was missed, or a paying user left on free because the tier
        write failed after every retry).

        Args:
            skip_manual_overrides: If True, skip users that have no
                stripe_subscription_id (they were manually upgraded).
            dry_run: If True, detect mismatches but do not apply fixes.

        Returns:
            Summary dict with checked, mismatches_found, fixed, errors, details.
        """
        if not self._use_db:
            return {
                "checked": 0,
                "mismatches_found": 0,
                "fixed": 0,
                "errors": 0,
                "details": [],
                "error": "Database not configured",
            }

        summary: dict[str, Any] = {
            "checked": 0,
            "mismatches_found": 0,
            "fixed": 0,
            "errors": 0,
            "details": [],
        }

        try:
            # 1. Every user on a paid tier, and every user with a recorded
            # Stripe subscription whatever their tier: a paying user whose tier
            # write was lost sits on free (or has no quota row at all).
            rows = await db_fetch(
                """
                SELECT
                    u.user_id,
                    COALESCE(uq.tier, 'free') AS tier,
                    COALESCE(
                        sc.customer_id,
                        (SELECT s.customer_id FROM stripe_subscriptions s
                         WHERE s.user_id = u.user_id AND s.customer_id IS NOT NULL
                         ORDER BY s.updated_at DESC LIMIT 1)
                    ) AS customer_id,
                    (SELECT s.subscription_id FROM stripe_subscriptions s
                     WHERE s.user_id = u.user_id AND s.status <> 'cancelled'
                     ORDER BY s.updated_at DESC LIMIT 1) AS subscription_id
                FROM (
                    SELECT user_id FROM user_quotas WHERE tier <> 'free'
                    UNION
                    SELECT user_id FROM stripe_subscriptions
                ) u
                LEFT JOIN user_quotas uq ON uq.user_id = u.user_id
                LEFT JOIN stripe_customers sc ON sc.user_id = u.user_id
                ORDER BY u.user_id
                """
            )

            if not rows:
                logger.info("Reconciliation: no paid or subscribed users found")
                return summary

            import stripe
            from src.payments.stripe_service import _subscription_period_end, stripe_service

            if not stripe_service.is_configured:
                logger.warning("Reconciliation aborted: Stripe not configured")
                summary["error"] = "Stripe not configured"
                return summary

            # Rate-limit bucket: max 10 Stripe API calls per second
            _RATE_LIMIT = 10
            _call_timestamps: list[float] = []

            async def _rate_limited_stripe_call(coro):
                """Enforce max 10 Stripe API calls per second."""
                now = time.monotonic()
                # Remove timestamps older than 1 second
                while _call_timestamps and _call_timestamps[0] < now - 1.0:
                    _call_timestamps.pop(0)
                if len(_call_timestamps) >= _RATE_LIMIT:
                    sleep_for = 1.0 - (now - _call_timestamps[0])
                    if sleep_for > 0:
                        await asyncio.sleep(sleep_for)
                _call_timestamps.append(time.monotonic())
                return await coro

            quota_service = get_quota_service()

            # Periods refunded in full or lost to a dispute: Stripe still says
            # the subscription is active, but they are not paid for.
            revoked_through = {
                str(r["subscription_id"]): r["revoked_through"]
                for r in await db_fetch(
                    """
                    SELECT subscription_id,
                           EXTRACT(EPOCH FROM revoked_through)::bigint AS revoked_through
                    FROM stripe_subscriptions
                    WHERE revoked_through IS NOT NULL
                    """
                )
            }

            # 2. Check each user against Stripe
            for row in rows:
                user_id = str(row["user_id"])
                db_tier = str(row["tier"])
                customer_id = row["customer_id"]
                subscription_id = row["subscription_id"]

                summary["checked"] += 1

                # Skip manually upgraded users if flag is set
                if skip_manual_overrides and not subscription_id and not customer_id:
                    logger.debug(
                        f"Reconciliation: skipping manually upgraded user "
                        f"{user_id[:8]}... (tier={db_tier})"
                    )
                    continue

                # If no customer_id, we cannot look them up in Stripe
                if not customer_id:
                    logger.debug(
                        f"Reconciliation: no Stripe customer for user "
                        f"{user_id[:8]}... - skipping"
                    )
                    continue

                try:
                    # 3. Look up subscription status in Stripe
                    status_result = await _rate_limited_stripe_call(
                        asyncio.to_thread(
                            stripe.Subscription.list,
                            customer=customer_id,
                            status="all",
                            limit=1,
                        )
                    )

                    subscriptions = status_result
                    if not subscriptions.data:
                        # No subscription in Stripe but user has paid tier
                        if db_tier != "free":
                            summary["mismatches_found"] += 1
                            detail = {
                                "user_id": user_id,
                                "customer_id": customer_id,
                                "db_tier": db_tier,
                                "stripe_status": "no_subscription",
                                "action": "downgrade_to_free",
                            }
                            if not dry_run:
                                await quota_service.set_user_tier(
                                    user_id, UsageTier.FREE
                                )
                                summary["fixed"] += 1
                                detail["applied"] = True
                            else:
                                detail["applied"] = False
                            summary["details"].append(detail)
                            logger.info(
                                f"Reconciliation: user {user_id[:8]}... "
                                f"has no Stripe subscription but DB tier={db_tier} "
                                f"-> {'downgraded' if not dry_run else 'would downgrade'} to free"
                            )
                        continue

                    sub = subscriptions.data[0]
                    stripe_status = sub.status
                    price_id = sub["items"]["data"][0]["price"]["id"]
                    stripe_tier = stripe_service.get_tier_for_price_id(price_id).value
                    if stripe_status in PAID_STATUSES and period_is_revoked(
                        revoked_through.get(getattr(sub, "id", None) or ""),
                        _subscription_period_end(sub),
                    ):
                        stripe_tier = UsageTier.FREE.value

                    # 4a. Stripe says it is not paying (canceled, expired, unpaid,
                    # paused, incomplete...) -> downgrade to free. past_due is
                    # handled below, so this matches _handle_subscription_updated.
                    if stripe_status not in PAID_STATUSES and stripe_status != "past_due":
                        if db_tier != "free":
                            summary["mismatches_found"] += 1
                            detail = {
                                "user_id": user_id,
                                "customer_id": customer_id,
                                "db_tier": db_tier,
                                "stripe_status": stripe_status,
                                "action": "downgrade_to_free",
                            }
                            if not dry_run:
                                await quota_service.set_user_tier(
                                    user_id, UsageTier.FREE
                                )
                                summary["fixed"] += 1
                                detail["applied"] = True
                            else:
                                detail["applied"] = False
                            summary["details"].append(detail)
                            logger.info(
                                f"Reconciliation: user {user_id[:8]}... "
                                f"Stripe status={stripe_status} but DB tier={db_tier} "
                                f"-> {'downgraded' if not dry_run else 'would downgrade'} to free"
                            )

                    # 4b. Stripe says active but tier doesn't match -> update to match
                    elif stripe_status in PAID_STATUSES:
                        if db_tier != stripe_tier:
                            summary["mismatches_found"] += 1
                            new_tier = _map_payments_tier_to_usage_tier(stripe_tier)
                            detail = {
                                "user_id": user_id,
                                "customer_id": customer_id,
                                "db_tier": db_tier,
                                "stripe_tier": stripe_tier,
                                "stripe_status": stripe_status,
                                "action": f"update_tier_to_{stripe_tier}",
                            }
                            if not dry_run:
                                await quota_service.set_user_tier(user_id, new_tier)
                                summary["fixed"] += 1
                                detail["applied"] = True
                            else:
                                detail["applied"] = False
                            summary["details"].append(detail)
                            logger.info(
                                f"Reconciliation: user {user_id[:8]}... "
                                f"Stripe tier={stripe_tier} but DB tier={db_tier} "
                                f"-> {'updated' if not dry_run else 'would update'} to {stripe_tier}"
                            )

                    # 4c. past_due -- leave alone, Stripe is still retrying
                    elif stripe_status == "past_due":
                        logger.debug(
                            f"Reconciliation: user {user_id[:8]}... "
                            f"is past_due - leaving tier={db_tier} unchanged"
                        )

                except Exception as e:
                    summary["errors"] += 1
                    summary["details"].append({
                        "user_id": user_id,
                        "error": str(e),
                    })
                    logger.error(
                        f"Reconciliation error for user {user_id[:8]}...: {e}"
                    )

        except Exception as e:
            logger.error(f"Reconciliation failed: {e}")
            summary["errors"] += 1
            summary["error"] = str(e)

        logger.info(
            f"Reconciliation complete: checked={summary['checked']}, "
            f"mismatches={summary['mismatches_found']}, "
            f"fixed={summary['fixed']}, errors={summary['errors']}"
        )
        return summary

    async def _get_user_id_from_customer(self, customer_id: str) -> Optional[str]:
        """
        Look up user_id from Stripe customer_id.

        First checks local mapping, then queries Stripe API if available.
        """
        if self._use_db:
            try:
                row = await db_fetchrow(
                    "SELECT user_id FROM stripe_customers WHERE customer_id = $1 LIMIT 1",
                    customer_id,
                )
                if row:
                    return str(row["user_id"])
            except Exception as e:
                logger.debug(f"Could not lookup customer mapping: {e}")

        # Fallback: query Stripe customer metadata
        try:
            import stripe
            if stripe.api_key:
                from src.payments.stripe_service import stripe_object_to_dict

                customer = stripe_object_to_dict(stripe.Customer.retrieve(customer_id))
                return (customer.get("metadata") or {}).get("user_id")
        except Exception as e:
            logger.debug(f"Could not retrieve customer from Stripe: {e}")

        return None

    async def _handle_checkout_completed(self, user_id: str, webhook_result: dict) -> dict:
        """
        Handle checkout.session.completed event.

        This fires when a user completes the Stripe checkout flow. We must:
        1. Store the customer mapping for future lookups.
        2. Activate the paid tier, since checkout.session.completed may arrive
           before subscription.created -- but only when Stripe says the
           subscription is active or trialing. A completed checkout whose first
           payment has not gone through (incomplete) must not grant the tier.

        The subscription is retrieved before anything is written; if that fails
        SubscriptionStateUnavailable propagates and Stripe retries the event.
        """
        from src.payments.stripe_service import stripe_service

        customer_id = webhook_result.get("customer_id")
        subscription_id = webhook_result.get("subscription_id")

        live = None
        if subscription_id:
            live = await self._retrieve_live_subscription(subscription_id)

        # Store customer mapping for future lookups
        if customer_id and self._use_db:
            await self._store_customer_mapping(user_id, customer_id)

        tier_value = None
        if live is not None and live.status in PAID_STATUSES and not await self._is_revoked(live):
            tier_value = stripe_service.get_tier_for_price_id(live.price_id or "").value

        if live is not None and tier_value and tier_value != "free":
            new_tier = _map_payments_tier_to_usage_tier(tier_value)
            # Recorded before the tier is written, so if that write keeps
            # failing, reconciliation still finds this paying subscription.
            if self._use_db:
                await self._store_subscription_mapping(
                    user_id, live.id, customer_id, new_tier.value, live.status
                )
            await get_quota_service().set_user_tier(user_id, new_tier)

            logger.info(
                f"Checkout completed for user {user_id[:8]}... - "
                f"tier activated: {new_tier.value} "
                f"(customer: {customer_id}, subscription: {subscription_id})"
            )

            return {
                "synced": True,
                "event_type": "checkout.session.completed",
                "user_id": user_id,
                "tier": new_tier.value,
                "action": "tier_activated_from_checkout",
            }

        logger.info(
            f"Checkout completed for user {user_id[:8]}... "
            f"(customer: {customer_id}, subscription: {subscription_id}, "
            f"status: {live.status if live else None})"
        )

        return {
            "synced": True,
            "event_type": "checkout.session.completed",
            "user_id": user_id,
            "action": "customer_mapping_stored",
        }

    async def _handle_subscription_created(self, user_id: str, webhook_result: dict) -> dict:
        """
        Handle customer.subscription.created event.

        Set the user's tier based on the new subscription. A subscription is
        created "incomplete" when its first payment has not gone through yet;
        that must not grant the paid tier (subscription.updated grants it once
        the payment succeeds). past_due leaves the current tier alone, as
        subscription.updated does, so the outcome does not depend on which of
        the two events arrives last. A payload without a status keeps the old
        behaviour of trusting the price.
        """
        tier_value = webhook_result.get("tier", "free")
        status = webhook_result.get("status")

        grace_period = status == "past_due"
        if not grace_period and status is not None and status not in PAID_STATUSES:
            tier_value = UsageTier.FREE.value
        new_tier = _map_payments_tier_to_usage_tier(tier_value)

        # Recorded before the tier is written, so if that write keeps failing,
        # reconciliation still finds this subscription.
        subscription_id = webhook_result.get("subscription_id")
        customer_id = webhook_result.get("customer_id")
        if subscription_id and self._use_db:
            await self._store_subscription_mapping(
                user_id, subscription_id, customer_id, new_tier.value, status or "active"
            )

        if grace_period:
            action = "grace_period_started"
        else:
            await get_quota_service().set_user_tier(user_id, new_tier)
            action = "tier_activated"

        logger.info(
            f"Subscription created for user {user_id[:8]}...: {new_tier.value}"
        )

        return {
            "synced": True,
            "event_type": "customer.subscription.created",
            "user_id": user_id,
            "tier": new_tier.value,
            "action": action,
        }

    async def _handle_subscription_updated(self, user_id: str, webhook_result: dict) -> dict:
        """
        Handle customer.subscription.updated event.

        Update tier if price changed, handle cancellation scheduling.
        CRITICAL: When the subscription is no longer active, downgrade to free.
        This prevents users from keeping Pro access after cancellation takes effect.
        """
        tier_value = webhook_result.get("tier", "free")
        status = webhook_result.get("status")
        cancel_at_period_end = webhook_result.get("cancel_at_period_end", False)

        quota_service = get_quota_service()

        if status in PAID_STATUSES:
            # Subscription is active -- sync the tier from the price
            new_tier = _map_payments_tier_to_usage_tier(tier_value)
            await quota_service.set_user_tier(user_id, new_tier)

            action = "tier_updated"
            if cancel_at_period_end:
                action = "tier_updated_cancellation_scheduled"
                logger.info(
                    f"Subscription will cancel at period end for user {user_id[:8]}..."
                )
        elif status == "past_due":
            # Payment failed but Stripe is still retrying.
            # Keep current tier but flag the account for grace period.
            new_tier = _map_payments_tier_to_usage_tier(tier_value)
            # Do NOT downgrade yet -- Stripe will send subscription.deleted
            # if all retries fail. But flag the subscription.
            if self._use_db:
                subscription_id = webhook_result.get("subscription_id")
                if subscription_id:
                    await self._update_subscription_payment_status(
                        subscription_id, "grace_period"
                    )
            action = "grace_period_started"
            logger.warning(
                f"Subscription past_due for user {user_id[:8]}... - grace period active"
            )
        else:
            # Subscription is no longer active (canceled, incomplete_expired, unpaid, etc.)
            # CRITICAL FIX: Downgrade to free tier immediately.
            new_tier = UsageTier.FREE
            await quota_service.set_user_tier(user_id, new_tier)
            action = f"downgraded_to_free_status_{status}"
            logger.info(
                f"Subscription status changed to '{status}' for user {user_id[:8]}... "
                f"- downgraded to FREE"
            )

        # Update subscription record in database
        subscription_id = webhook_result.get("subscription_id")
        if subscription_id and self._use_db:
            await self._update_subscription_record(
                subscription_id, new_tier.value, status, cancel_at_period_end
            )

        logger.info(
            f"Subscription updated for user {user_id[:8]}...: "
            f"tier={new_tier.value}, status={status}"
        )

        return {
            "synced": True,
            "event_type": "customer.subscription.updated",
            "user_id": user_id,
            "tier": new_tier.value,
            "status": status,
            "cancel_at_period_end": cancel_at_period_end,
            "action": action,
        }

    async def _handle_subscription_deleted(self, user_id: str, webhook_result: dict) -> dict:
        """
        Handle customer.subscription.deleted event.

        Downgrade user to free tier. This is the definitive signal that the
        subscription has ended (after all retry attempts or immediate cancellation).
        The sync passes the subscription's live status; if Stripe says it is
        still paying or in its grace period, that state is applied instead.
        """
        status = webhook_result.get("status")
        if status in PAID_STATUSES or status == "past_due":
            return await self._handle_subscription_updated(user_id, webhook_result)

        quota_service = get_quota_service()
        await quota_service.set_user_tier(user_id, UsageTier.FREE)

        # Update subscription mapping if we have one
        subscription_id = webhook_result.get("subscription_id")
        if subscription_id and self._use_db:
            await self._mark_subscription_cancelled(subscription_id)

        logger.info(f"Subscription deleted for user {user_id[:8]}... - downgraded to FREE")

        return {
            "synced": True,
            "event_type": "customer.subscription.deleted",
            "user_id": user_id,
            "tier": UsageTier.FREE.value,
            "action": "downgraded_to_free",
        }

    async def _handle_invoice_paid(self, user_id: str, webhook_result: dict) -> dict:
        """
        Handle invoice.paid event.

        Confirms payment was successful. Clear any grace period flags and
        ensure the user's tier is correct.
        """
        amount_paid = webhook_result.get("amount_paid", 0)
        subscription_id = webhook_result.get("subscription_id")

        # Clear grace period flag if subscription had one
        if subscription_id and self._use_db:
            await self._update_subscription_payment_status(subscription_id, "current")

        # Log payment for analytics
        if self._use_db:
            await self._record_payment(
                user_id,
                subscription_id,
                amount_paid,
                webhook_result.get("invoice_id"),
            )

        logger.info(
            f"Invoice paid for user {user_id[:8]}...: "
            f"${amount_paid / 100:.2f}"
        )

        return {
            "synced": True,
            "event_type": "invoice.paid",
            "user_id": user_id,
            "amount_paid": amount_paid,
            "action": "payment_recorded",
        }

    async def _handle_invoice_payment_failed(self, user_id: str, webhook_result: dict) -> dict:
        """
        Handle invoice.payment_failed event.

        Log the failure and flag the account. Do NOT immediately downgrade --
        Stripe will retry and send subscription.updated (past_due) or
        subscription.deleted if all retries fail.
        """
        attempt_count = webhook_result.get("attempt_count", 1)
        subscription_id = webhook_result.get("subscription_id")

        logger.warning(
            f"Invoice payment failed for user {user_id[:8]}... "
            f"(attempt {attempt_count}, subscription: {subscription_id})"
        )

        # Flag the subscription for grace period tracking
        if subscription_id and self._use_db:
            await self._update_subscription_payment_status(
                subscription_id, "payment_failed"
            )

        # Record payment failure for tracking
        if self._use_db:
            await self._record_payment_failure(
                user_id,
                subscription_id,
                attempt_count,
            )

        return {
            "synced": True,
            "event_type": "invoice.payment_failed",
            "user_id": user_id,
            "attempt_count": attempt_count,
            "action": "payment_failure_recorded",
        }

    async def _store_customer_mapping(self, user_id: str, customer_id: str) -> None:
        """Store mapping between user_id and Stripe customer_id."""
        if not self._use_db:
            return

        try:
            await db_execute(
                """
                INSERT INTO stripe_customers (user_id, customer_id, created_at, updated_at)
                VALUES ($1, $2, NOW(), NOW())
                ON CONFLICT (user_id) DO UPDATE SET
                    customer_id = EXCLUDED.customer_id,
                    updated_at = NOW()
                """,
                user_id,
                customer_id,
            )
        except Exception as e:
            logger.error(f"Failed to store customer mapping: {e}")

    async def _store_subscription_mapping(
        self,
        user_id: str,
        subscription_id: str,
        customer_id: Optional[str],
        tier: str,
        status: str = "active",
    ) -> None:
        """Store subscription details for tracking."""
        if not self._use_db:
            return

        try:
            await db_execute(
                """
                INSERT INTO stripe_subscriptions (
                    subscription_id,
                    user_id,
                    customer_id,
                    tier,
                    status,
                    payment_status,
                    created_at,
                    updated_at
                ) VALUES ($1, $2, $3, $4, $5, 'current', NOW(), NOW())
                ON CONFLICT (subscription_id) DO UPDATE SET
                    user_id = EXCLUDED.user_id,
                    customer_id = EXCLUDED.customer_id,
                    tier = EXCLUDED.tier,
                    status = EXCLUDED.status,
                    payment_status = EXCLUDED.payment_status,
                    updated_at = NOW()
                """,
                subscription_id,
                user_id,
                customer_id,
                tier,
                status,
            )
        except Exception as e:
            logger.error(f"Failed to store subscription mapping: {e}")

    async def _update_subscription_record(
        self,
        subscription_id: str,
        tier: str,
        status: Optional[str],
        cancel_at_period_end: bool,
    ) -> None:
        """Update subscription record with latest state from Stripe."""
        if not self._use_db:
            return

        try:
            await db_execute(
                """
                UPDATE stripe_subscriptions
                SET tier = $2,
                    status = $3,
                    cancel_at_period_end = $4,
                    updated_at = NOW()
                WHERE subscription_id = $1
                """,
                subscription_id,
                tier,
                status or "unknown",
                cancel_at_period_end,
            )
        except Exception as e:
            logger.error(f"Failed to update subscription record: {e}")

    async def _update_subscription_payment_status(
        self,
        subscription_id: str,
        payment_status: str,
    ) -> None:
        """Update the payment_status flag on a subscription."""
        if not self._use_db:
            return

        try:
            await db_execute(
                """
                UPDATE stripe_subscriptions
                SET payment_status = $2,
                    updated_at = NOW()
                WHERE subscription_id = $1
                """,
                subscription_id,
                payment_status,
            )
        except Exception as e:
            logger.error(f"Failed to update subscription payment status: {e}")

    async def _mark_subscription_cancelled(self, subscription_id: str) -> None:
        """Mark a subscription as cancelled in the database."""
        if not self._use_db:
            return

        try:
            await db_execute(
                """
                UPDATE stripe_subscriptions
                SET status = 'cancelled',
                    payment_status = 'current',
                    cancelled_at = NOW(),
                    updated_at = NOW()
                WHERE subscription_id = $1
                """,
                subscription_id,
            )
        except Exception as e:
            logger.error(f"Failed to mark subscription cancelled: {e}")

    async def _record_payment(
        self,
        user_id: str,
        subscription_id: Optional[str],
        amount_cents: int,
        invoice_id: Optional[str] = None,
    ) -> None:
        """Record a successful payment (once per invoice; a refund may have recorded it first)."""
        if not self._use_db:
            return

        try:
            await db_execute(
                """
                INSERT INTO payments (
                    user_id,
                    subscription_id,
                    amount_cents,
                    invoice_id,
                    status,
                    paid_at,
                    created_at
                ) VALUES ($1, $2, $3, $4, 'paid', NOW(), NOW())
                ON CONFLICT (invoice_id) WHERE invoice_id IS NOT NULL DO NOTHING
                """,
                user_id,
                subscription_id,
                int(amount_cents or 0),
                invoice_id,
            )
        except Exception as e:
            logger.error(f"Failed to record payment: {e}")

    async def _record_reversal(
        self, user_id: str, link: ChargeLink, dispute_lost: bool
    ) -> None:
        """
        Record a refund or lost dispute on the invoice's payment row.

        refunded_cents takes the charge's cumulative refunded amount, never
        decreases (so a late, older event changes nothing) and is capped at the
        amount paid (a CHECK constraint holds it there too). The row is created
        if the invoice.paid event has not been processed yet.
        """
        if not self._use_db:
            return

        try:
            await db_execute(
                """
                INSERT INTO payments (
                    user_id,
                    subscription_id,
                    amount_cents,
                    invoice_id,
                    refunded_cents,
                    status,
                    paid_at,
                    created_at
                ) VALUES ($1, $2, $3::integer, $4, LEAST($5::integer, $3::integer), $6, NOW(), NOW())
                ON CONFLICT (invoice_id) WHERE invoice_id IS NOT NULL DO UPDATE SET
                    refunded_cents = LEAST(
                        payments.amount_cents,
                        GREATEST(payments.refunded_cents, EXCLUDED.refunded_cents)
                    ),
                    status = CASE WHEN EXCLUDED.status = 'dispute_lost'
                                  THEN 'dispute_lost' ELSE payments.status END
                """,
                user_id,
                link.subscription_id,
                link.invoice_amount_paid,
                link.invoice_id,
                link.amount_refunded,
                "dispute_lost" if dispute_lost else "paid",
            )
        except Exception as e:
            # Non-fatal: the amounts are for the record; access is decided below.
            logger.error(f"Failed to record reversal of invoice {link.invoice_id}: {e}")

    async def _record_revocation(
        self, user_id: str, link: ChargeLink, live: LiveSubscription
    ) -> None:
        """
        Remember the reversed invoice's service period on the subscription.

        Only ever moves revoked_through forward, so redelivery and out-of-order
        events change nothing. Raises on a database error: without the record,
        the next subscription event or reconciliation would grant the period
        again, so the webhook fails and Stripe retries it.
        """
        if not self._use_db:
            logger.warning(
                f"No database: revocation of {link.subscription_id} through "
                f"{link.period_end} is not remembered"
            )
            return

        await db_execute(
            """
            INSERT INTO stripe_subscriptions (
                subscription_id, user_id, customer_id, tier, status,
                revoked_through, revoked_invoice_id, created_at, updated_at
            ) VALUES ($1, $2, $3, 'free', $4, to_timestamp($5), $6, NOW(), NOW())
            ON CONFLICT (subscription_id) DO UPDATE SET
                revoked_invoice_id = CASE
                    WHEN stripe_subscriptions.revoked_through IS NULL
                      OR EXCLUDED.revoked_through >= stripe_subscriptions.revoked_through
                    THEN EXCLUDED.revoked_invoice_id
                    ELSE stripe_subscriptions.revoked_invoice_id END,
                revoked_through = GREATEST(
                    stripe_subscriptions.revoked_through, EXCLUDED.revoked_through
                ),
                updated_at = NOW()
            """,
            link.subscription_id,
            user_id,
            link.customer_id,
            live.status,
            link.period_end,
            link.invoice_id,
        )

    async def _retrieve_charge_link(self, charge_id: str) -> Optional[ChargeLink]:
        """The charge and the invoice it paid, live; raises ChargeStateUnavailable."""
        from src.payments.stripe_service import stripe_service

        try:
            return await stripe_service.retrieve_charge_link(charge_id)
        except Exception as e:
            raise ChargeStateUnavailable(charge_id) from e

    async def _handle_charge_reversal(
        self, webhook_result: dict
    ) -> tuple[dict, Optional[str]]:
        """
        Handle charge.refunded and charge.dispute.closed.

        Policy: a full refund or a lost dispute ends paid access for the period
        the charge paid for; a partial refund keeps it, and an open or won
        dispute changes nothing. The charge, its invoice and the subscription
        are read live, so a late or repeated event applies what Stripe holds
        now. Paid access ends only when the reversed invoice paid for the
        subscription's current period (see period_is_revoked).

        The Stripe subscription is NOT cancelled here: it may bill again at the
        next renewal, which then restores paid access. A charge that cannot be
        linked to a subscription and a user is logged and acknowledged.
        """
        event_type = webhook_result.get("event_type")
        charge_id = webhook_result.get("charge_id")
        dispute = event_type == WebhookEventType.CHARGE_DISPUTE_CLOSED.value

        def not_synced(reason: str, user_id: Optional[str] = None) -> tuple[dict, Optional[str]]:
            return {"synced": False, "reason": reason, "event_type": event_type}, user_id

        if dispute and webhook_result.get("dispute_status") != "lost":
            return not_synced("dispute_not_lost")
        if not charge_id:
            logger.warning(f"{event_type} without a charge id - nothing to apply")
            return not_synced("charge_not_linked")

        link = await self._retrieve_charge_link(charge_id)
        if link is None:
            logger.warning(
                f"{event_type}: charge {charge_id} paid no subscription invoice - "
                f"no change to any tier"
            )
            return not_synced("charge_not_linked")

        # Read before anything is written, so a failed read writes nothing.
        live = (
            await self._retrieve_live_subscription(link.subscription_id)
            if dispute or link.fully_refunded
            else None
        )

        row = await self._subscription_row(link.subscription_id) or {}
        user_id = row.get("user_id")
        if not user_id and link.customer_id:
            user_id = await self._get_user_id_from_customer(link.customer_id)
        if not user_id:
            logger.warning(
                f"{event_type}: charge {charge_id} (subscription {link.subscription_id}) "
                f"has no known user - no change to any tier"
            )
            return not_synced("no_user_id")
        user_id = str(user_id)

        await self._record_reversal(user_id, link, dispute_lost=dispute)

        result = {
            "synced": True,
            "event_type": event_type,
            "user_id": user_id,
            "charge_id": charge_id,
            "invoice_id": link.invoice_id,
            "subscription_id": link.subscription_id,
            "amount_refunded": link.amount_refunded,
        }
        if live is None:
            logger.info(
                f"Partial refund on {charge_id} for user {user_id[:8]}... "
                f"({link.amount_refunded}/{link.amount}) - paid access kept"
            )
            return {**result, "action": "partial_refund_recorded"}, user_id

        if link.period_end is None:
            logger.error(
                f"{event_type}: invoice {link.invoice_id} has no service period - "
                f"cannot tell which period to revoke; no change to any tier"
            )
            return not_synced("charge_not_linked", user_id)

        await self._record_revocation(user_id, link, live)

        if not period_is_revoked(link.period_end, live.current_period_end):
            logger.info(
                f"{event_type} on {charge_id} reversed an earlier period of "
                f"{link.subscription_id} - current access unchanged"
            )
            return {**result, "action": "earlier_period_reversed"}, user_id

        await get_quota_service().set_user_tier(user_id, UsageTier.FREE)
        logger.warning(
            f"Paid access ended for user {user_id[:8]}...: "
            f"{'dispute lost' if dispute else 'full refund'} on {charge_id} "
            f"(invoice {link.invoice_id}). Subscription {link.subscription_id} is "
            f"still '{live.status}' in Stripe and was NOT cancelled; cancel it in "
            f"the Stripe dashboard if it should not renew"
        )
        return {**result, "action": "paid_access_revoked"}, user_id

    async def _record_payment_failure(
        self,
        user_id: str,
        subscription_id: Optional[str],
        attempt_count: int,
    ) -> None:
        """Record a payment failure for tracking."""
        if not self._use_db:
            return

        try:
            await db_execute(
                """
                INSERT INTO payment_failures (
                    user_id,
                    subscription_id,
                    attempt_count,
                    failed_at,
                    created_at
                ) VALUES ($1, $2, $3, NOW(), NOW())
                """,
                user_id,
                subscription_id,
                int(attempt_count or 1),
            )
        except Exception as e:
            logger.error(f"Failed to record payment failure: {e}")


# Stored statuses of a subscription Stripe can never bill again.
_ENDED_STATUSES = ("cancelled", "canceled", "incomplete_expired")


async def recorded_subscription_ids(user_id: str) -> tuple[str, ...]:
    """
    The subscriptions recorded for a user that have not ended.

    Checkout asks Stripe about each before opening a session, so a subscription
    on a customer Stripe's search did not return still counts. Without a
    database there is nothing recorded; a database error raises, so checkout
    fails instead of risking a second subscription.
    """
    if not is_database_configured():
        return ()
    rows = await db_fetch(
        """
        SELECT subscription_id FROM stripe_subscriptions
        WHERE user_id = $1 AND status <> ALL($2::text[])
        ORDER BY updated_at DESC
        """,
        user_id,
        list(_ENDED_STATUSES),
    )
    return tuple(str(row["subscription_id"]) for row in rows)


# Singleton instance
_sync_service: Optional[SubscriptionSyncService] = None


def get_sync_service() -> SubscriptionSyncService:
    """Get the singleton subscription sync service instance."""
    global _sync_service
    if _sync_service is None:
        _sync_service = SubscriptionSyncService()
    return _sync_service


async def sync_webhook_event(webhook_result: dict) -> dict:
    """Sync a Stripe webhook event to the database."""
    return await get_sync_service().sync_webhook_event(webhook_result)
