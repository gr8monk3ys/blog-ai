"""
Delete a user's account data at their own request.

Order matters: open subscriptions are cancelled in Stripe first, so a failure
there leaves the account whole instead of billing someone who has no account.
Then everything the user made is deleted in one transaction. Billing records
(payments, payment failures, Stripe events, the Stripe customer and subscription
rows) are kept as the record of what was charged. The caller deletes the Clerk
user afterwards.
"""

from __future__ import annotations

import asyncio
import logging
import os
from dataclasses import dataclass, field

import stripe

from src import db

logger = logging.getLogger(__name__)

# (table, owner column). Children of these go by ON DELETE CASCADE:
# research_sources, kb_embeddings. Tables a deployment doesn't have are skipped.
OWNED_TABLES: tuple[tuple[str, str], ...] = (
    ("generated_content", "user_id"),
    ("brand_profiles", "user_id"),
    ("templates", "user_id"),
    ("voice_samples", "user_id"),
    ("voice_fingerprints", "user_id"),
    ("research_queries", "user_id"),
    ("kb_documents", "user_id"),
    ("conversations", "owner_id"),
    ("content_versions", "created_by"),
    ("content_performance", "user_id"),
    ("performance_events", "user_id"),
    ("content_recommendations", "user_id"),
    ("app_workflow_executions", "user_id"),
    ("app_workflows", "user_id"),
    ("app_sso_user_sessions", "user_id"),
    ("api_keys", "user_id"),
    ("webhook_recent_events", "user_id"),
    ("webhook_subscriptions", "user_id"),
    ("usage_records", "user_id"),
    ("user_quotas", "user_id"),
    ("organization_members", "user_id"),
)

# Stripe statuses that can still bill.
OPEN_STATUSES = frozenset({"active", "trialing", "past_due", "unpaid", "incomplete"})


class AccountDeletionError(Exception):
    """The account was not deleted; nothing was removed."""


@dataclass
class AccountDeletionResult:
    rows_deleted: int = 0
    subscriptions_cancelled: list[str] = field(default_factory=list)


def _stripe_configured() -> bool:
    key = os.environ.get("STRIPE_SECRET_KEY")
    if key:
        stripe.api_key = key
    return bool(key)


async def _open_subscriptions(conn, user_id: str) -> tuple[list[str], list[str]]:
    """Recorded customers and the subscriptions our own records say are open."""
    customers = await conn.fetch(
        "SELECT customer_id FROM stripe_customers WHERE user_id = $1 "
        "UNION SELECT customer_id FROM stripe_subscriptions "
        "WHERE user_id = $1 AND customer_id IS NOT NULL",
        user_id,
    )
    recorded = await conn.fetch(
        "SELECT subscription_id FROM stripe_subscriptions "
        "WHERE user_id = $1 AND status = ANY($2::text[])",
        user_id,
        list(OPEN_STATUSES),
    )
    return [r["customer_id"] for r in customers], [r["subscription_id"] for r in recorded]


async def _cancel_in_stripe(customer_ids: list[str], recorded_open: list[str]) -> list[str]:
    """Cancel every subscription Stripe or our records hold open. Raises on any Stripe error."""
    to_cancel: list[str] = []
    for customer_id in customer_ids:
        listed = await asyncio.to_thread(
            stripe.Subscription.list, customer=customer_id, status="all", limit=100
        )
        to_cancel += [s.id for s in listed.data if s.status in OPEN_STATUSES]
    # A recorded open subscription Stripe didn't list is cancelled too; Stripe says if it is gone.
    to_cancel += [s for s in recorded_open if s not in to_cancel]

    cancelled = []
    for subscription_id in to_cancel:
        await asyncio.to_thread(stripe.Subscription.cancel, subscription_id)
        cancelled.append(subscription_id)
    return cancelled


async def delete_account(user_id: str) -> AccountDeletionResult:
    pool = await db.get_pool()
    if pool is None:
        raise AccountDeletionError("database is not configured")

    async with pool.acquire() as conn:
        customer_ids, recorded_open = await _open_subscriptions(conn, user_id)

        cancelled: list[str] = []
        if customer_ids or recorded_open:
            if not _stripe_configured():
                if recorded_open:
                    raise AccountDeletionError("an open subscription can't be cancelled here")
            else:
                try:
                    cancelled = await _cancel_in_stripe(customer_ids, recorded_open)
                except Exception as e:
                    logger.error("Account deletion stopped: Stripe cancel failed: %s", e)
                    raise AccountDeletionError("the subscription could not be cancelled") from e

        rows = 0
        async with conn.transaction():
            if cancelled:
                await conn.execute(
                    "UPDATE stripe_subscriptions SET status = 'canceled', "
                    "cancelled_at = NOW(), updated_at = NOW() "
                    "WHERE subscription_id = ANY($1::text[])",
                    cancelled,
                )
            for table, column in OWNED_TABLES:
                if not await conn.fetchval("SELECT to_regclass($1)", f"public.{table}"):
                    continue
                status = await conn.execute(f"DELETE FROM {table} WHERE {column} = $1", user_id)
                rows += int(status.split()[-1])
            status = await conn.execute(
                "DELETE FROM organizations o WHERE o.created_by = $1 AND NOT EXISTS "
                "(SELECT 1 FROM organization_members m WHERE m.org_id = o.id)",
                user_id,
            )
            rows += int(status.split()[-1])

    logger.info(
        "Account deleted: %s rows, %s subscriptions cancelled", rows, len(cancelled)
    )
    return AccountDeletionResult(rows_deleted=rows, subscriptions_cancelled=cancelled)
