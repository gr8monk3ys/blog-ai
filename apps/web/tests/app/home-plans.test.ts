import { describe, expect, it } from 'vitest'

import { PRICING_TIERS } from '../../app/_home/data'
import { FALLBACK_PRICING_TIERS } from '../../app/pricing/tiers'

/**
 * The home page's plan cards and /pricing must sell the same plans: the home
 * Free card once listed "Starter SEO workflow access", which /pricing (and the
 * API's PRICING_TIERS) never offered.
 */
describe('home page plans', () => {
  it('list the same price and features as /pricing for every plan', () => {
    for (const homeTier of PRICING_TIERS) {
      const pricingTier = FALLBACK_PRICING_TIERS.find((tier) => tier.name === homeTier.name)
      expect(pricingTier, homeTier.name).toBeDefined()
      expect(homeTier.price).toBe('$' + String(pricingTier?.price_monthly))
      expect(homeTier.features).toEqual(pricingTier?.features)
    }
  })
})
