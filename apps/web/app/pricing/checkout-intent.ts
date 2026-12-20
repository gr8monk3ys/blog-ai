import type { UsageTier } from '../../types/usage'

export type BillingCycle = 'monthly' | 'yearly'

/**
 * Where /pricing sends a signed-out visitor who picks a plan: sign-up (Clerk's
 * form links to sign-in for returning users and carries `redirect_url` across),
 * then back to /pricing with the plan and billing cycle they chose, where the
 * page resumes that checkout. Free has no checkout, so it is plain sign-up.
 */
export function signUpPathFor(tier: UsageTier, billing: BillingCycle): string {
  if (tier === 'free') return '/sign-up'
  const back = `/pricing?plan=${tier}&billing=${billing}`
  return `/sign-up?redirect_url=${encodeURIComponent(back)}`
}

export interface CheckoutIntent {
  tier: 'starter' | 'pro'
  billing: BillingCycle
}

/** The plan a visitor picked before signing up, read back from signUpPathFor's return URL. */
export function readCheckoutIntent(search: string): CheckoutIntent | null {
  const params = new URLSearchParams(search)
  const tier = params.get('plan')
  const billing = params.get('billing')
  if (tier !== 'starter' && tier !== 'pro') return null
  return { tier, billing: billing === 'yearly' ? 'yearly' : 'monthly' }
}
