import { afterEach, describe, expect, it, vi } from 'vitest'

const apiFetch = vi.hoisted(() => vi.fn(async () => ({ tools: [], total: 0 })))
vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  apiFetch,
}))

import { MAX_TOOLS_PER_REQUEST, toolsApi } from '../../lib/tools-api'

/**
 * GET /api/v1/tools accepts limit 1..100 (apps/api/app/routes/tools.py). The
 * tool directory and category pages asked for 500, got a 422 every time, and
 * quietly rendered the bundled SAMPLE_TOOLS instead of the live catalogue.
 */
describe('toolsApi.listTools limit', () => {
  afterEach(() => apiFetch.mockClear())

  it('never asks the API for more tools than it allows in one request', async () => {
    await toolsApi.listTools({ limit: 500 })
    const url = String(apiFetch.mock.calls[0]?.[0])
    expect(new URL(url, 'http://x').searchParams.get('limit')).toBe(String(MAX_TOOLS_PER_REQUEST))
    expect(MAX_TOOLS_PER_REQUEST).toBe(100)
  })
})
