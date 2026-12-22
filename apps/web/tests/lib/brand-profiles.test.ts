import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/api', () => ({ getDefaultHeaders: async () => ({}) }))

import { fetchBrandProfiles } from '../../lib/brand-profiles'

const respond = (body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => body })))

describe('fetchBrandProfiles', () => {
  beforeEach(() => vi.unstubAllGlobals())

  it('returns an empty list when the person has no brand voices yet', async () => {
    respond({ success: true, data: [] })
    await expect(fetchBrandProfiles()).resolves.toEqual([])
  })

  it('throws instead of standing in sample brands when the request fails', async () => {
    respond({ success: false, error: 'Brand profiles unavailable' })
    await expect(fetchBrandProfiles()).rejects.toThrow(/didn’t load/)
  })

  it('asks for active profiles only when told to', async () => {
    respond({ success: true, data: [] })
    await fetchBrandProfiles({ activeOnly: true })
    expect(fetch).toHaveBeenCalledWith('/api/brand-profiles?activeOnly=true', { headers: {} })
  })
})
