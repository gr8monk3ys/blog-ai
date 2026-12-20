-- Migration 011: refunds and lost disputes on subscription charges
--
-- Policy: a full refund or a lost dispute of the charge that paid for a
-- subscription's current period ends paid access; a partial refund keeps it.
-- The Stripe subscription is not cancelled, so Stripe keeps reporting it
-- active. src/payments/subscription_sync.py records the reversed invoice's
-- service period here and grants FREE while the subscription's current period
-- ends on or before it; a renewal paid by a newer invoice moves past it.
--
-- Idempotent, so it is safe to run against an already-populated database.

ALTER TABLE stripe_subscriptions
  ADD COLUMN IF NOT EXISTS revoked_through timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_invoice_id text;

-- One payment row per Stripe invoice, so a refund lands on the row the
-- invoice.paid event recorded (or creates it, if the refund is processed first).
ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS invoice_id text,
  ADD COLUMN IF NOT EXISTS refunded_cents integer NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_invoice_id
  ON payments(invoice_id)
  WHERE invoice_id IS NOT NULL;

-- A recorded refund never exceeds what was paid.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payments_refunded_cents_within_amount'
  ) THEN
    ALTER TABLE payments
      ADD CONSTRAINT payments_refunded_cents_within_amount
      CHECK (refunded_cents >= 0 AND refunded_cents <= amount_cents);
  END IF;
END $$;
