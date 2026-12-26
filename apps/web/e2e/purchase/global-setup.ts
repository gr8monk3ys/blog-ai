import { clerkSetup } from '@clerk/testing/playwright'

import { assertLocalUrl, assertTestKey } from './guards'

/** Refuses live keys and remote servers, then fetches a Clerk testing token. */
export default async function globalSetup(): Promise<void> {
  assertTestKey('STRIPE_TEST_SECRET_KEY', process.env.STRIPE_TEST_SECRET_KEY, ['sk_test_'])
  assertTestKey('CLERK_SECRET_KEY', process.env.CLERK_SECRET_KEY, ['sk_test_'])
  assertTestKey('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, ['pk_test_'])
  assertLocalUrl('PURCHASE_BASE_URL', process.env.PURCHASE_BASE_URL)
  assertLocalUrl('PURCHASE_API_URL', process.env.PURCHASE_API_URL)
  await clerkSetup()
}
