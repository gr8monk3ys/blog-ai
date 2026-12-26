import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useUsageCheck } from '../../components/UsageIndicator'

/**
 * GET /usage/quota/check answers a used-up quota with a 429 whose `error`
 * says which limit was hit and when it resets. The generators replaced it
 * with a generic "You have reached your usage limit", so a free user could
 * not tell a monthly limit from a daily one or when to come back.
 */
afterEach(() => {
  vi.unstubAllGlobals()
})

function stubCheck(response: Response) {
  vi.stubGlobal('fetch', vi.fn(async () => response))
}

describe('useUsageCheck', () => {
  it("passes on the API's message when the quota is used up", async () => {
    stubCheck(
      new Response(
        JSON.stringify({
          success: false,
          error: 'Monthly quota of 5 generations exceeded. Resets on 2027-01-01.',
          error_code: 'QUOTA_EXCEEDED',
        }),
        { status: 429 }
      )
    )
    const { result } = renderHook(() => useUsageCheck())

    await expect(result.current.checkUsage()).resolves.toEqual({
      allowed: false,
      message: 'Monthly quota of 5 generations exceeded. Resets on 2027-01-01.',
    })
  })

  it('has no message when the 429 body has none', async () => {
    stubCheck(new Response('not json', { status: 429 }))
    const { result } = renderHook(() => useUsageCheck())

    await expect(result.current.checkUsage()).resolves.toEqual({ allowed: false, message: null })
  })

  it('allows generation while quota remains', async () => {
    stubCheck(
      new Response(JSON.stringify({ success: true, has_quota: true, daily_remaining: 1 }), {
        status: 200,
      })
    )
    const { result } = renderHook(() => useUsageCheck())

    await expect(result.current.checkUsage()).resolves.toEqual({ allowed: true, message: null })
  })
})
