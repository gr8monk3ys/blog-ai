/**
 * Before the servers start: the test prices and the Clerk issuer, printed as
 * KEY=value lines for scripts/purchase-test.sh to export.
 *
 *   bun e2e/purchase/setup.ts
 *
 * Reads STRIPE_TEST_SECRET_KEY and NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY only.
 */
import { clerkIssuer } from './guards'
import { TEST_PRICES, ensurePrice, hasDefaultPortal } from './stripe'

const issuer = clerkIssuer(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '')

if (!(await hasDefaultPortal())) {
  console.error(
    'Stripe test mode has no saved customer portal, so the cancel step cannot open it.\n' +
      'Open https://dashboard.stripe.com/test/settings/billing/portal, allow customers to cancel\n' +
      'subscriptions, press Save, then run this again.',
  )
  process.exit(1)
}

for (const plan of TEST_PRICES) {
  console.log(`${plan.env}=${await ensurePrice(plan)}`)
}
console.log(`CLERK_JWT_ISSUER=${issuer}`)
console.log(`CLERK_JWKS_URL=${issuer}/.well-known/jwks.json`)
