"""
Pydantic models for Stripe payment integration.
"""

from enum import Enum
from typing import Optional
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, field_validator

# A generous cap on redirect URLs: real ones are far shorter.
MAX_REDIRECT_URL_LENGTH = 2048


def require_redirect_url(value: str) -> str:
    """
    Accept only an absolute http(s) URL with a host, as Stripe needs for the
    page it sends the customer back to. Whitespace and control characters are
    refused rather than left for urlsplit to strip, so what is checked is what
    Stripe receives.
    """
    if any(ch.isspace() or ord(ch) < 32 or ord(ch) == 127 for ch in value):
        raise ValueError("must not contain whitespace or control characters")
    parts = urlsplit(value)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError("must be an absolute http(s) URL")
    return value


class SubscriptionTier(str, Enum):
    """Subscription tier levels."""

    FREE = "free"
    STARTER = "starter"
    PRO = "pro"
    BUSINESS = "business"


class SubscriptionInterval(str, Enum):
    """Billing interval options."""

    MONTH = "month"
    YEAR = "year"


class CheckoutSessionRequest(BaseModel):
    """Request to create a Stripe checkout session."""

    price_id: str = Field(
        ...,
        description="Stripe price ID for the subscription tier",
        min_length=1,
        max_length=255,
    )
    success_url: str = Field(
        ...,
        description="URL to redirect to after successful checkout",
        max_length=MAX_REDIRECT_URL_LENGTH,
    )
    cancel_url: str = Field(
        ...,
        description="URL to redirect to if checkout is cancelled",
        max_length=MAX_REDIRECT_URL_LENGTH,
    )

    @field_validator("success_url", "cancel_url")
    @classmethod
    def check_redirect_urls(cls, value: str) -> str:
        return require_redirect_url(value)


class CheckoutSessionResponse(BaseModel):
    """Response containing checkout session details."""

    success: bool = True
    session_id: str = Field(..., description="Stripe checkout session ID")
    url: str = Field(..., description="URL to redirect the user to for checkout")


class PortalSessionRequest(BaseModel):
    """Request to create a Stripe customer portal session."""

    return_url: str = Field(
        ...,
        description="URL to redirect to when the user exits the portal",
        max_length=MAX_REDIRECT_URL_LENGTH,
    )

    @field_validator("return_url")
    @classmethod
    def check_return_url(cls, value: str) -> str:
        return require_redirect_url(value)


class PortalSessionResponse(BaseModel):
    """Response containing customer portal session details."""

    success: bool = True
    url: str = Field(..., description="URL to redirect the user to for the portal")


class SubscriptionStatus(BaseModel):
    """Current subscription status for a user."""

    success: bool = True
    has_subscription: bool = Field(
        ...,
        description="Whether the user has an active subscription",
    )
    tier: SubscriptionTier = Field(
        default=SubscriptionTier.FREE,
        description="Current subscription tier",
    )
    status: Optional[str] = Field(
        None,
        description="Stripe subscription status (active, past_due, canceled, etc.)",
    )
    current_period_end: Optional[int] = Field(
        None,
        description="Unix timestamp when the current billing period ends",
    )
    cancel_at_period_end: bool = Field(
        False,
        description="Whether the subscription will cancel at period end",
    )
    customer_id: Optional[str] = Field(
        None,
        description="Stripe customer ID",
    )
    generations_limit: int = Field(
        5,
        description="Monthly generation limit based on tier",
    )


# Stripe subscription statuses that pay for the subscription's tier. Every other
# status (past_due, incomplete, canceled, unpaid, paused...) does not grant one.
PAID_SUBSCRIPTION_STATUSES = frozenset({"active", "trialing"})


class AlreadySubscribed(Exception):
    """
    The user already has an active or trialing subscription.

    Raised before a checkout session is created: a second subscription would
    bill alongside the first, and cancelling either would then downgrade the
    user while the other still charges. Plan changes go through the billing
    portal instead.
    """

    def __init__(self, subscription_id: str):
        super().__init__(f"Already subscribed ({subscription_id})")
        self.subscription_id = subscription_id


class LiveSubscription(BaseModel):
    """
    A subscription as Stripe reports it now, fetched with Subscription.retrieve.

    Webhooks arrive in no guaranteed order, so a late older event carries a stale
    status; the sync applies this state instead of the event's payload. A
    response without an id or status fails validation and is treated as a failed
    retrieve (the webhook errors and Stripe retries).
    """

    id: str = Field(..., min_length=1)
    status: str = Field(..., min_length=1)
    price_id: Optional[str] = None
    cancel_at_period_end: bool = False
    # Unix seconds. API versions from 2025-03-31 (basil) moved it onto the items.
    current_period_end: Optional[int] = None

    @classmethod
    def from_stripe(cls, data: dict) -> "LiveSubscription":
        items = (data.get("items") or {}).get("data") or []
        price = (items[0].get("price") or {}) if items else {}
        period_end = data.get("current_period_end") or (
            items[0].get("current_period_end") if items else None
        )
        return cls(
            id=data.get("id"),
            status=data.get("status"),
            price_id=price.get("id"),
            cancel_at_period_end=bool(data.get("cancel_at_period_end")),
            current_period_end=period_end,
        )


class ChargeLink(BaseModel):
    """
    A charge as Stripe reports it now, with the subscription invoice it paid.

    Built by StripeService.retrieve_charge_link from the live charge, the
    invoice payment that links it to an invoice, and that invoice. A charge
    that paid no subscription invoice has no ChargeLink.
    """

    charge_id: str = Field(..., min_length=1)
    amount: int = Field(..., ge=0)
    amount_refunded: int = Field(0, ge=0)
    refunded: bool = False
    invoice_id: str = Field(..., min_length=1)
    subscription_id: str = Field(..., min_length=1)
    customer_id: Optional[str] = None
    invoice_amount_paid: int = Field(0, ge=0)
    # Unix seconds: the end of the latest service period the invoice paid for.
    period_end: Optional[int] = None

    @property
    def fully_refunded(self) -> bool:
        """Refunded in full, by one refund or several partial ones that add up."""
        return self.refunded or (self.amount > 0 and self.amount_refunded >= self.amount)


class WebhookEventType(str, Enum):
    """Stripe webhook event types we handle."""

    CHECKOUT_COMPLETED = "checkout.session.completed"
    SUBSCRIPTION_CREATED = "customer.subscription.created"
    SUBSCRIPTION_UPDATED = "customer.subscription.updated"
    SUBSCRIPTION_DELETED = "customer.subscription.deleted"
    INVOICE_PAID = "invoice.paid"
    INVOICE_PAYMENT_FAILED = "invoice.payment_failed"
    CHARGE_REFUNDED = "charge.refunded"
    CHARGE_DISPUTE_CLOSED = "charge.dispute.closed"


class WebhookResponse(BaseModel):
    """Response for webhook processing."""

    success: bool = True
    message: str = Field(default="Webhook processed successfully")


class PricingTier(BaseModel):
    """Pricing tier configuration."""

    name: str
    tier: SubscriptionTier
    price_monthly: int = Field(..., description="Monthly price in cents")
    price_yearly: int = Field(..., description="Yearly price in cents")
    generations_per_month: int
    features: list[str]
    stripe_price_id_monthly: Optional[str] = None
    stripe_price_id_yearly: Optional[str] = None


# Needs a SERP/Tavily key on the API; /pricing drops it when none is configured.
RESEARCH_MODE_FEATURE = "Research mode"

# Tier configurations with pricing and limits
PRICING_TIERS: dict[SubscriptionTier, PricingTier] = {
    SubscriptionTier.FREE: PricingTier(
        name="Free",
        tier=SubscriptionTier.FREE,
        price_monthly=0,
        price_yearly=0,
        generations_per_month=5,
        features=[
            "5 generations per month",
            "Basic blog generation",
            "Standard support",
        ],
    ),
    SubscriptionTier.STARTER: PricingTier(
        name="Starter",
        tier=SubscriptionTier.STARTER,
        price_monthly=1900,  # $19.00
        price_yearly=19000,  # $190.00 (save ~17%)
        generations_per_month=50,
        features=[
            "50 generations per month",
            "Blog and book generation",
            RESEARCH_MODE_FEATURE,
            "Priority support",
        ],
    ),
    SubscriptionTier.PRO: PricingTier(
        name="Pro",
        tier=SubscriptionTier.PRO,
        price_monthly=4900,  # $49.00
        price_yearly=49000,  # $490.00 (save ~17%)
        generations_per_month=200,
        features=[
            "200 generations per month",
            "All content types",
            "Bulk generation",
            "Brand voice training",
            "Priority support",
        ],
    ),
    SubscriptionTier.BUSINESS: PricingTier(
        name="Business",
        tier=SubscriptionTier.BUSINESS,
        price_monthly=14900,  # $149.00
        price_yearly=149000,  # $1490.00 (save ~17%)
        generations_per_month=1000,
        features=[
            "1000 generations per month",
            "All Pro features",
            "API access",
            "Custom integrations",
            "Dedicated support",
        ],
    ),
}


def get_tier_generation_limit(tier: SubscriptionTier) -> int:
    """Get the monthly generation limit for a tier."""
    return PRICING_TIERS[tier].generations_per_month
