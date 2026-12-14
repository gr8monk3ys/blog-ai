import type { Metadata } from 'next'
import PricingPageClient from './PricingPageClient'
import { loadPricingTiers } from './tiers'

export const metadata: Metadata = {
  title: 'Pricing',
  description:
    'Blog AI is priced by the post: Free with 3 posts, Creator at $29 for 20 posts and one trained voice, Team at $99 for 60 posts and five voices.',
}

export default async function PricingPage() {
  // Resolved on the server so the plan cards are in the document. See the note
  // on FALLBACK_PRICING_TIERS in ./tiers for why this is not a client fetch.
  const initialTiers = await loadPricingTiers()

  return <PricingPageClient initialTiers={initialTiers} />
}
