"""
Stripe payment service for subscription management.

This module provides functions for:
- Creating checkout sessions for new subscriptions
- Managing customer portal sessions
- Handling Stripe webhooks
- Querying subscription status
"""

import asyncio
import logging
import os
from functools import partial
from typing import Any, Optional

import stripe

from src import db

# Stripe's Python SDK has changed where errors live across major versions.
# - Older versions: `stripe.error` is an importable module.
# - Newer versions (e.g. stripe>=14): errors are exposed at top-level and
#   `stripe.error` is an attribute pointing at `stripe._error` (not importable).
try:  # pragma: no cover - depends on installed Stripe version
    from stripe.error import SignatureVerificationError, StripeError  # type: ignore
except Exception:  # pragma: no cover
    from stripe import SignatureVerificationError, StripeError  # type: ignore

from src.types.payments import (
    PAID_SUBSCRIPTION_STATUSES,
    PRICING_TIERS,
    AlreadySubscribed,
    ChargeLink,
    LiveSubscription,
    SubscriptionInterval,
    SubscriptionStatus,
    SubscriptionTier,
    WebhookEventType,
    get_tier_generation_limit,
)

logger = logging.getLogger(__name__)


def _stripe_sdk_major() -> int:
    """Major version of the installed Stripe SDK (0 when it cannot be determined)."""
    try:
        from importlib.metadata import version

        return int(version("stripe").split(".", 1)[0])
    except Exception:  # pragma: no cover - metadata missing or unparsable
        return 0


def card_only_checkout_params() -> dict:
    """
    Checkout Session parameter restricting payment to cards.

    stripe>=16 pins API version 2026-09-30.endive, which removed
    `payment_method_types` from Checkout Session creation in favour of
    `allowed_payment_method_types` (a filter over the dynamically eligible
    methods). Older SDKs pin API versions that only know the legacy name.
    """
    if _stripe_sdk_major() >= 16:
        return {"allowed_payment_method_types": ["card"]}
    return {"payment_method_types": ["card"]}


def stripe_object_to_dict(obj: Any) -> Any:
    """
    Plain-dict view of a Stripe API object.

    Up to stripe 12 a StripeObject was a dict subclass, so `obj.get(...)` worked.
    From stripe 13 it is not: `.get()` raises AttributeError ("'get' is a dict
    method") and `to_dict()` is the supported conversion. The locked SDK is 15.x,
    so every handler that called `.get()` on a webhook payload failed before it
    could record the subscription. Dicts (old SDKs, tests) pass through.
    """
    if isinstance(obj, dict) or not hasattr(obj, "to_dict"):
        return obj
    return obj.to_dict()


def _invoice_subscription_id(invoice: dict) -> Optional[str]:
    """
    Subscription ID of an invoice payload.

    API versions from 2025-03-31 (basil) moved `invoice.subscription` to
    `invoice.parent.subscription_details.subscription`; read both.
    """
    subscription_id = invoice.get("subscription")
    if subscription_id:
        return subscription_id
    parent = invoice.get("parent") or {}
    details = parent.get("subscription_details") or {}
    return details.get("subscription")


def _expandable_id(value: Any) -> Optional[str]:
    """The id of an expandable field, whether Stripe returned the id or the object."""
    if isinstance(value, dict):
        return value.get("id")
    return value or None


def _invoice_period_end(invoice: dict) -> Optional[int]:
    """End of the latest service period an invoice's lines bill for."""
    lines = (invoice.get("lines") or {}).get("data") or []
    ends = [
        (line.get("period") or {}).get("end")
        for line in lines
    ]
    ends = [end for end in ends if end]
    return max(ends) if ends else None


def _subscription_period_end(subscription: Any) -> Optional[int]:
    """
    Current period end of a subscription object.

    API versions from 2025-03-31 (basil) moved `current_period_end` from the
    subscription onto its items, where the attribute no longer exists on the
    SDK object and reading it raises AttributeError; read both.
    """
    period_end = getattr(subscription, "current_period_end", None)
    if period_end:
        return period_end
    try:
        return subscription["items"]["data"][0]["current_period_end"]
    except (KeyError, IndexError, TypeError):
        return None


class StripeService:
    """
    Service class for Stripe payment operations.

    Handles subscription management, checkout sessions, and webhook processing.
    """

    def __init__(self) -> None:
        """Initialize Stripe with API key from environment."""
        self._api_key = os.environ.get("STRIPE_SECRET_KEY")
        self._webhook_secret = os.environ.get("STRIPE_WEBHOOK_SECRET")
        # Unset: Stripe uses the account's default portal, saved in the dashboard.
        self._portal_configuration = os.environ.get("STRIPE_BILLING_PORTAL_CONFIGURATION_ID")
        # Support both legacy single-ID env vars (STRIPE_PRICE_ID_*) and
        # per-interval env vars (STRIPE_PRICE_ID_*_{MONTHLY|YEARLY}).
        self._price_ids = {
            SubscriptionTier.STARTER: {
                SubscriptionInterval.MONTH.value: os.environ.get("STRIPE_PRICE_ID_STARTER_MONTHLY")
                or os.environ.get("STRIPE_PRICE_ID_STARTER"),
                SubscriptionInterval.YEAR.value: os.environ.get("STRIPE_PRICE_ID_STARTER_YEARLY"),
            },
            SubscriptionTier.PRO: {
                SubscriptionInterval.MONTH.value: os.environ.get("STRIPE_PRICE_ID_PRO_MONTHLY")
                or os.environ.get("STRIPE_PRICE_ID_PRO"),
                SubscriptionInterval.YEAR.value: os.environ.get("STRIPE_PRICE_ID_PRO_YEARLY"),
            },
            SubscriptionTier.BUSINESS: {
                SubscriptionInterval.MONTH.value: os.environ.get("STRIPE_PRICE_ID_BUSINESS_MONTHLY")
                or os.environ.get("STRIPE_PRICE_ID_BUSINESS"),
                SubscriptionInterval.YEAR.value: os.environ.get("STRIPE_PRICE_ID_BUSINESS_YEARLY"),
            },
        }

        if self._api_key:
            stripe.api_key = self._api_key
            logger.info("Stripe initialized successfully")
        else:
            logger.warning("STRIPE_SECRET_KEY not configured - payment features disabled")

    @property
    def is_configured(self) -> bool:
        """Check if Stripe is properly configured."""
        return bool(self._api_key)

    @property
    def has_configured_plans(self) -> bool:
        """Return True when at least one plan price ID is configured.

        Distinguishes an operator misconfiguration (Stripe key set but no
        STRIPE_PRICE_ID_* values) from a client sending an unknown price_id, so
        checkout can surface a clear, actionable error instead of a confusing
        'invalid price_id' for every plan.
        """
        for ids in self._price_ids.values():
            for pid in ids.values():
                if pid:
                    return True
        return False

    def _ensure_configured(self) -> None:
        """Raise an error if Stripe is not configured."""
        if not self.is_configured:
            raise ValueError(
                "Stripe is not configured. Set STRIPE_SECRET_KEY environment variable."
            )

    def get_price_id_for_tier(self, tier: SubscriptionTier) -> Optional[str]:
        """Get the Stripe price ID for a subscription tier (monthly by default)."""
        ids = self._price_ids.get(tier) or {}
        return ids.get(SubscriptionInterval.MONTH.value)

    def get_price_id_for_tier_interval(
        self,
        tier: SubscriptionTier,
        interval: SubscriptionInterval,
    ) -> Optional[str]:
        """Get the Stripe price ID for a subscription tier + billing interval."""
        ids = self._price_ids.get(tier) or {}
        return ids.get(interval.value)

    def get_price_ids_for_tier(self, tier: SubscriptionTier) -> dict[str, Optional[str]]:
        """Get both monthly/yearly Stripe price IDs for a tier."""
        ids = self._price_ids.get(tier) or {}
        return {
            SubscriptionInterval.MONTH.value: ids.get(SubscriptionInterval.MONTH.value),
            SubscriptionInterval.YEAR.value: ids.get(SubscriptionInterval.YEAR.value),
        }

    def get_tier_for_price_id(self, price_id: str) -> SubscriptionTier:
        """Get the subscription tier for a Stripe price ID."""
        if not price_id:
            return SubscriptionTier.FREE
        for tier, ids in self._price_ids.items():
            for pid in ids.values():
                if pid and pid == price_id:
                    return tier
        return SubscriptionTier.FREE

    def is_configured_price_id(self, price_id: str) -> bool:
        """Return True when the price_id is one of the configured plan price IDs."""
        if not price_id:
            return False
        for ids in self._price_ids.values():
            for pid in ids.values():
                if pid and pid == price_id:
                    return True
        return False

    async def get_or_create_customer(
        self,
        user_id: str,
        email: Optional[str] = None,
    ) -> str:
        """
        Get existing Stripe customer or create a new one.

        The customer recorded in stripe_customers comes first. Customer.search
        is only the fallback: Stripe documents it as eventually consistent (a
        new customer can take up to a minute to appear), so a second checkout
        soon after the first would otherwise make a second customer, and the
        already-subscribed check, which reads one customer, would miss the
        first one's subscription.

        Args:
            user_id: Internal user identifier
            email: User's email address (optional)

        Returns:
            Stripe customer ID
        """
        self._ensure_configured()

        customer_id = await self._recorded_customer_id(user_id)
        if customer_id:
            return customer_id

        # Search for existing customer by metadata (run sync Stripe call in thread pool)
        try:
            customers = await asyncio.to_thread(
                stripe.Customer.search,
                query=f'metadata["user_id"]:"{user_id}"',
            )
            if customers.data:
                await self._record_customer_id(user_id, customers.data[0].id)
                return customers.data[0].id
        except StripeError as e:
            logger.warning(f"Error searching for customer: {e}")

        # Create new customer (run sync Stripe call in thread pool). The
        # idempotency key returns the same customer if this is retried within
        # Stripe's 24 hours, even when recording it below failed.
        try:
            customer = await asyncio.to_thread(
                partial(
                    stripe.Customer.create,
                    email=email,
                    metadata={"user_id": user_id},
                    idempotency_key=f"customer-for-user-{user_id}",
                )
            )
            logger.info(f"Created Stripe customer {customer.id} for user {user_id}")
        except StripeError as e:
            logger.error(f"Error creating customer: {e}")
            raise
        await self._record_customer_id(user_id, customer.id)
        return customer.id

    async def _recorded_customer_id(self, user_id: str) -> Optional[str]:
        """
        The customer stripe_customers records for the user, if Stripe has it.

        None without a database. A database error raises, so checkout fails
        rather than risk a second customer.
        """
        row = await db.fetchrow(
            "SELECT customer_id FROM stripe_customers WHERE user_id = $1", user_id
        )
        if not row:
            return None
        customer_id = row["customer_id"]
        try:
            customer = await asyncio.to_thread(stripe.Customer.retrieve, customer_id)
        except StripeError as e:
            # A recorded id Stripe does not know (say, from test mode) is skipped.
            if getattr(e, "code", None) == "resource_missing":
                return None
            raise
        if getattr(customer, "deleted", False):
            return None
        return customer_id

    async def _record_customer_id(self, user_id: str, customer_id: str) -> None:
        """Record the user's customer in stripe_customers (no-op without a database)."""
        try:
            await db.execute(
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
            logger.error(f"Failed to record Stripe customer for user {user_id}: {e}")

    async def create_checkout_session(
        self,
        price_id: str,
        user_id: str,
        success_url: str,
        cancel_url: str,
        customer_email: Optional[str] = None,
        known_subscription_ids: tuple[str, ...] = (),
    ) -> dict:
        """
        Create a Stripe checkout session for subscription.

        Args:
            price_id: Stripe price ID for the subscription
            user_id: Internal user identifier
            success_url: URL to redirect on successful checkout
            cancel_url: URL to redirect on cancelled checkout
            customer_email: Optional customer email for prefill
            known_subscription_ids: Subscriptions recorded for the user that
                may not belong to the customer found here (Customer.search is
                eventually consistent, so a recent customer can be missed)

        Returns:
            Dictionary with session_id and url

        Raises:
            AlreadySubscribed: Stripe holds an active or trialing subscription
                for the user; no session is created.
        """
        self._ensure_configured()

        try:
            # Get or create customer
            customer_id = await self.get_or_create_customer(user_id, customer_email)

            paying = await self._paying_subscription_id(customer_id, known_subscription_ids)
            if paying:
                logger.info(
                    f"Checkout refused for user {user_id}: subscription {paying} is already paying"
                )
                raise AlreadySubscribed(paying)

            # Create checkout session (run sync Stripe call in thread pool)
            session = await asyncio.to_thread(
                partial(
                    stripe.checkout.Session.create,
                    customer=customer_id,
                    **card_only_checkout_params(),
                    line_items=[
                        {
                            "price": price_id,
                            "quantity": 1,
                        }
                    ],
                    mode="subscription",
                    success_url=success_url,
                    cancel_url=cancel_url,
                    metadata={
                        "user_id": user_id,
                    },
                    subscription_data={
                        "metadata": {
                            "user_id": user_id,
                        },
                    },
                    allow_promotion_codes=True,
                )
            )

            logger.info(
                f"Created checkout session {session.id} for user {user_id}"
            )

            return {
                "session_id": session.id,
                "url": session.url,
            }

        except StripeError as e:
            logger.error(f"Error creating checkout session: {e}")
            raise

    async def _paying_subscription_id(
        self,
        customer_id: str,
        known_subscription_ids: tuple[str, ...] = (),
    ) -> Optional[str]:
        """
        An active or trialing subscription Stripe holds for this user, if any.

        Reads the customer's subscriptions and then each recorded subscription
        not among them. Any other Stripe error raises: checkout fails rather
        than risk a second subscription.
        """
        subscriptions = await asyncio.to_thread(
            partial(stripe.Subscription.list, customer=customer_id, status="all", limit=100)
        )
        seen = set()
        for subscription in subscriptions.data:
            seen.add(subscription.id)
            if subscription.status in PAID_SUBSCRIPTION_STATUSES:
                return subscription.id

        for subscription_id in known_subscription_ids:
            if subscription_id in seen:
                continue
            try:
                live = await self.retrieve_subscription(subscription_id)
            except StripeError as e:
                # A recorded id Stripe does not know (say, from test mode) bills nothing.
                if getattr(e, "code", None) == "resource_missing":
                    continue
                raise
            if live.status in PAID_SUBSCRIPTION_STATUSES:
                return live.id
        return None

    async def create_customer_portal_session(
        self,
        customer_id: str,
        return_url: str,
    ) -> str:
        """
        Create a Stripe customer portal session.

        Args:
            customer_id: Stripe customer ID
            return_url: URL to redirect when exiting portal

        Returns:
            Portal session URL
        """
        self._ensure_configured()

        try:
            # Create portal session (run sync Stripe call in thread pool)
            session = await asyncio.to_thread(
                partial(
                    stripe.billing_portal.Session.create,
                    customer=customer_id,
                    return_url=return_url,
                    **(
                        {"configuration": self._portal_configuration}
                        if self._portal_configuration
                        else {}
                    ),
                )
            )

            logger.info(f"Created portal session for customer {customer_id}")
            return session.url

        except StripeError as e:
            logger.error(f"Error creating portal session: {e}")
            raise

    async def get_subscription_status(
        self,
        customer_id: str,
    ) -> SubscriptionStatus:
        """
        Get the current subscription status for a customer.

        Args:
            customer_id: Stripe customer ID

        Returns:
            SubscriptionStatus with current tier and details
        """
        self._ensure_configured()

        try:
            # List subscriptions (run sync Stripe call in thread pool)
            subscriptions = await asyncio.to_thread(
                partial(
                    stripe.Subscription.list,
                    customer=customer_id,
                    status="all",
                    limit=1,
                )
            )

            if not subscriptions.data:
                return SubscriptionStatus(
                    has_subscription=False,
                    tier=SubscriptionTier.FREE,
                    customer_id=customer_id,
                    generations_limit=get_tier_generation_limit(SubscriptionTier.FREE),
                )

            subscription = subscriptions.data[0]
            price_id = subscription["items"]["data"][0]["price"]["id"]
            tier = self.get_tier_for_price_id(price_id)

            # Check if subscription is in an active state
            active_statuses = ["active", "trialing"]
            is_active = subscription.status in active_statuses

            return SubscriptionStatus(
                has_subscription=is_active,
                tier=tier if is_active else SubscriptionTier.FREE,
                status=subscription.status,
                current_period_end=_subscription_period_end(subscription),
                cancel_at_period_end=subscription.cancel_at_period_end,
                customer_id=customer_id,
                generations_limit=get_tier_generation_limit(
                    tier if is_active else SubscriptionTier.FREE
                ),
            )

        except StripeError as e:
            logger.error(f"Error getting subscription status: {e}")
            raise

    async def retrieve_subscription(self, subscription_id: str) -> LiveSubscription:
        """
        The subscription's current state from Stripe.

        Raises on any Stripe or validation error: callers must not fall back to
        a webhook payload, which may be older than what Stripe holds now.
        """
        self._ensure_configured()
        subscription = await asyncio.to_thread(
            stripe.Subscription.retrieve, subscription_id
        )
        return LiveSubscription.from_stripe(stripe_object_to_dict(subscription))

    async def retrieve_charge_link(self, charge_id: str) -> Optional[ChargeLink]:
        """
        A charge and the subscription invoice it paid, as Stripe holds them now.

        Returns None when the charge paid no subscription invoice (a one-off
        charge, or an invoice outside a subscription). Raises on any Stripe
        error, so the webhook fails and Stripe retries it.

        API versions from 2025-03-31 (basil) removed `charge.invoice`; the link
        is the invoice payment recorded against the charge's payment intent.
        Older versions still carry `charge.invoice`, which is read first.
        """
        self._ensure_configured()
        charge = stripe_object_to_dict(
            await asyncio.to_thread(stripe.Charge.retrieve, charge_id)
        )

        invoice_id = _expandable_id(charge.get("invoice"))
        payment_intent = _expandable_id(charge.get("payment_intent"))
        if not invoice_id and payment_intent:
            payments = stripe_object_to_dict(
                await asyncio.to_thread(
                    partial(
                        stripe.InvoicePayment.list,
                        payment={"type": "payment_intent", "payment_intent": payment_intent},
                        limit=1,
                    )
                )
            )
            data = payments.get("data") or []
            if data:
                invoice_id = _expandable_id(stripe_object_to_dict(data[0]).get("invoice"))
        if not invoice_id:
            return None

        invoice = stripe_object_to_dict(
            await asyncio.to_thread(stripe.Invoice.retrieve, invoice_id)
        )
        subscription_id = _invoice_subscription_id(invoice)
        if not subscription_id:
            return None

        return ChargeLink(
            charge_id=charge_id,
            amount=charge.get("amount") or 0,
            amount_refunded=charge.get("amount_refunded") or 0,
            refunded=bool(charge.get("refunded")),
            invoice_id=invoice_id,
            subscription_id=subscription_id,
            customer_id=_expandable_id(invoice.get("customer")),
            invoice_amount_paid=invoice.get("amount_paid") or 0,
            period_end=_invoice_period_end(invoice),
        )

    async def get_customer_id_for_user(self, user_id: str) -> Optional[str]:
        """
        Get the Stripe customer ID for an internal user ID.

        Args:
            user_id: Internal user identifier

        Returns:
            Stripe customer ID or None if not found
        """
        self._ensure_configured()

        try:
            # Search for customer (run sync Stripe call in thread pool)
            customers = await asyncio.to_thread(
                stripe.Customer.search,
                query=f'metadata["user_id"]:"{user_id}"',
            )
            if customers.data:
                return customers.data[0].id
            return None
        except StripeError as e:
            logger.error(f"Error searching for customer: {e}")
            return None

    def handle_webhook(
        self,
        payload: bytes,
        sig_header: str,
    ) -> dict:
        """
        Handle incoming Stripe webhook events.

        Args:
            payload: Raw request body bytes
            sig_header: Stripe signature header value

        Returns:
            Dictionary with event type and relevant data
        """
        self._ensure_configured()

        if not self._webhook_secret:
            raise ValueError(
                "Webhook secret not configured. Set STRIPE_WEBHOOK_SECRET."
            )

        try:
            event = stripe.Webhook.construct_event(
                payload,
                sig_header,
                self._webhook_secret,
            )
        except SignatureVerificationError as e:
            logger.error(f"Webhook signature verification failed: {e}")
            raise ValueError("Invalid webhook signature")

        event_type = event["type"]
        data = stripe_object_to_dict(event["data"]["object"])

        logger.info(f"Processing webhook event: {event_type}")

        result = {
            "event_type": event_type,
            "event_id": event["id"],
        }

        # Handle specific event types
        if event_type == WebhookEventType.CHECKOUT_COMPLETED.value:
            result["customer_id"] = data.get("customer")
            result["subscription_id"] = data.get("subscription")
            result["user_id"] = data.get("metadata", {}).get("user_id")
            result["mode"] = data.get("mode")
            result["payment_status"] = data.get("payment_status")
            result["amount_total"] = data.get("amount_total")
            result["currency"] = data.get("currency")
            customer_details = data.get("customer_details") or {}
            result["customer_email"] = customer_details.get("email")
            result["customer_name"] = customer_details.get("name")
            logger.info(
                f"Checkout completed for user {result.get('user_id')}"
            )

        elif event_type == WebhookEventType.SUBSCRIPTION_CREATED.value:
            result["customer_id"] = data.get("customer")
            result["subscription_id"] = data.get("id")
            result["status"] = data.get("status")
            result["user_id"] = data.get("metadata", {}).get("user_id")
            price_id = data["items"]["data"][0]["price"]["id"]
            result["tier"] = self.get_tier_for_price_id(price_id).value
            logger.info(
                f"Subscription created for user {result.get('user_id')}: {result.get('tier')}"
            )

        elif event_type == WebhookEventType.SUBSCRIPTION_UPDATED.value:
            result["customer_id"] = data.get("customer")
            result["subscription_id"] = data.get("id")
            result["status"] = data.get("status")
            result["cancel_at_period_end"] = data.get("cancel_at_period_end")
            result["user_id"] = data.get("metadata", {}).get("user_id")
            price_id = data["items"]["data"][0]["price"]["id"]
            result["tier"] = self.get_tier_for_price_id(price_id).value
            logger.info(
                f"Subscription updated for user {result.get('user_id')}: {result.get('status')}"
            )

        elif event_type == WebhookEventType.SUBSCRIPTION_DELETED.value:
            result["customer_id"] = data.get("customer")
            result["subscription_id"] = data.get("id")
            result["user_id"] = data.get("metadata", {}).get("user_id")
            logger.info(
                f"Subscription deleted for user {result.get('user_id')}"
            )

        elif event_type == WebhookEventType.INVOICE_PAID.value:
            result["customer_id"] = data.get("customer")
            result["subscription_id"] = _invoice_subscription_id(data)
            result["invoice_id"] = data.get("id")
            result["amount_paid"] = data.get("amount_paid")
            logger.info(
                f"Invoice paid for customer {result.get('customer_id')}"
            )

        elif event_type == WebhookEventType.INVOICE_PAYMENT_FAILED.value:
            result["customer_id"] = data.get("customer")
            result["subscription_id"] = _invoice_subscription_id(data)
            result["attempt_count"] = data.get("attempt_count")
            logger.warning(
                f"Invoice payment failed for customer {result.get('customer_id')}"
            )

        elif event_type == WebhookEventType.CHARGE_REFUNDED.value:
            # The sync reads the charge's refunded amounts live; only its id is used.
            result["charge_id"] = data.get("id")
            result["customer_id"] = data.get("customer")
            logger.info(f"Charge refunded: {result.get('charge_id')}")

        elif event_type == WebhookEventType.CHARGE_DISPUTE_CLOSED.value:
            result["charge_id"] = _expandable_id(data.get("charge"))
            result["dispute_status"] = data.get("status")
            logger.info(
                f"Dispute closed on charge {result.get('charge_id')}: "
                f"{result.get('dispute_status')}"
            )

        return result


# Global service instance
stripe_service = StripeService()


# Convenience functions that use the global instance
async def create_checkout_session(
    price_id: str,
    user_id: str,
    success_url: str,
    cancel_url: str,
    customer_email: Optional[str] = None,
) -> dict:
    """Create a Stripe checkout session. See StripeService.create_checkout_session."""
    return await stripe_service.create_checkout_session(
        price_id, user_id, success_url, cancel_url, customer_email
    )


async def create_customer_portal_session(
    customer_id: str,
    return_url: str,
) -> str:
    """Create a customer portal session. See StripeService.create_customer_portal_session."""
    return await stripe_service.create_customer_portal_session(customer_id, return_url)


async def get_subscription_status(customer_id: str) -> SubscriptionStatus:
    """Get subscription status. See StripeService.get_subscription_status."""
    return await stripe_service.get_subscription_status(customer_id)


def handle_webhook(payload: bytes, sig_header: str) -> dict:
    """Handle webhook event. See StripeService.handle_webhook."""
    return stripe_service.handle_webhook(payload, sig_header)
