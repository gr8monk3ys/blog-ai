import type { ApiEnvelope } from '../types/api'
import type { BrandProfile } from '../types/brand'
import { getDefaultHeaders } from './api'

export const PROFILES_UNAVAILABLE =
  'Your brand voices didn’t load. Check your connection and try again.'

/**
 * The signed-in person's own brand voices. An empty list means they have none
 * yet; a failure throws. It never stands in sample profiles: a made-up brand
 * shown as theirs would also be written into their drafts.
 */
export async function fetchBrandProfiles({
  activeOnly = false,
}: { activeOnly?: boolean } = {}): Promise<BrandProfile[]> {
  const response = await fetch(`/api/brand-profiles${activeOnly ? '?activeOnly=true' : ''}`, {
    headers: await getDefaultHeaders(),
  })
  const data = (await response.json()) as ApiEnvelope<BrandProfile[]>
  if (!data.success || !Array.isArray(data.data)) {
    throw new Error(PROFILES_UNAVAILABLE)
  }
  return data.data
}
