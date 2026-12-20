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
