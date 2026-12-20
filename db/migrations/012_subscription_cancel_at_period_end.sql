-- Migration 012: store whether a subscription ends at the close of its period
--
-- src/payments/subscription_sync.py (_update_subscription_record) has always
-- written stripe_subscriptions.cancel_at_period_end, but no migration created
-- the column. Every UPDATE failed, the error was logged and swallowed, and the
-- stored tier and status never followed Stripe after a subscription change.
--
-- Idempotent, so it is safe to run against an already-populated database.

ALTER TABLE stripe_subscriptions
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false;
