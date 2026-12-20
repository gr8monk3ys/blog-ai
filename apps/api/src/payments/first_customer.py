"""
Side effects of a customer's first paid subscription.

1. A personal thank-you email from the founder, sent through Resend's HTTP API.
   Off unless CUSTOMER_WELCOME_ENABLED is "true".
2. One row posted to the Customers sheet webhook, when CUSTOMERS_SHEET_WEBHOOK_URL is set.

Both are courtesy side effects: every error is logged and swallowed, so the
Stripe webhook result never depends on them.
"""

import logging
import os
from datetime import datetime, timezone
from typing import Optional

import httpx

logger = logging.getLogger(__name__)

RESEND_URL = "https://api.resend.com/emails"
REPLY_TO = "lorenzosca7@gmail.com"
SUBJECT = "Thanks for subscribing to Blog AI"
TIMEOUT_SECONDS = 10.0

_BODY = (
    "Hi {first_name},\n"
    "\n"
    "Thanks for subscribing to Blog AI. You're one of our first paying customers, "
    "and that means a lot to me.\n"
    "\n"
    "If anything is confusing or broken, just reply to this email. It comes straight "
    "to me, and I read every one.\n"
    "\n"
    "Lorenzo\n"
    "Founder, Blog AI\n"
)


def build_welcome_email(name: Optional[str]) -> tuple[str, str]:
    """Subject and plain-text body, greeting the first name or "there"."""
    parts = (name or "").split()
    return SUBJECT, _BODY.format(first_name=parts[0] if parts else "there")


async def _post(url: str, payload: dict, headers: Optional[dict] = None) -> None:
    async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as client:
        response = await client.post(url, json=payload, headers=headers or {})
        response.raise_for_status()


async def _send_welcome_email(email: Optional[str], name: Optional[str]) -> None:
    if os.getenv("CUSTOMER_WELCOME_ENABLED", "").strip().lower() != "true":
        return
    api_key = os.getenv("RESEND_API_KEY", "").strip()
    sender = os.getenv("CUSTOMER_WELCOME_FROM", "").strip()
    if not (api_key and sender and email):
        logger.warning(
            "Customer welcome email skipped: RESEND_API_KEY, CUSTOMER_WELCOME_FROM "
            "or the customer's email is missing"
        )
        return
    subject, text = build_welcome_email(name)
    await _post(
        RESEND_URL,
        {"from": sender, "to": [email], "reply_to": REPLY_TO, "subject": subject, "text": text},
        {"Authorization": f"Bearer {api_key}"},
    )
    logger.info("Customer welcome email sent")


async def _post_sheet_row(webhook_result: dict, plan: str) -> None:
    url = os.getenv("CUSTOMERS_SHEET_WEBHOOK_URL", "").strip()
    if not url:
        return
    amount_total = webhook_result.get("amount_total")
    await _post(
        url,
        {
            "token": os.getenv("CUSTOMERS_SHEET_TOKEN", ""),
            "app": "Blog AI",
            "date": datetime.now(timezone.utc).date().isoformat(),
            "name": webhook_result.get("customer_name") or "",
            "email": webhook_result.get("customer_email") or "",
            "plan": plan,
            "amount": f"{amount_total / 100:.2f}" if amount_total is not None else "",
            "currency": webhook_result.get("currency") or "",
            "stripeCustomerId": webhook_result.get("customer_id") or "",
        },
    )
    logger.info("Customers sheet row posted")


async def notify_first_paid_subscription(webhook_result: dict, plan: str) -> None:
    """Run both side effects in turn; neither may raise."""
    try:
        await _send_welcome_email(
            webhook_result.get("customer_email"), webhook_result.get("customer_name")
        )
    except Exception as e:
        logger.warning(f"Customer welcome email failed: {e}")
    try:
        await _post_sheet_row(webhook_result, plan)
    except Exception as e:
        logger.warning(f"Customers sheet row failed: {e}")
