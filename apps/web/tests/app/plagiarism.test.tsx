import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('../../components/SiteHeader', () => ({ default: () => null }))

import PlagiarismPageClient from '../../app/plagiarism/PlagiarismPageClient'
import { API_ENDPOINTS } from '../../lib/api'

/**
 * GET /api/v1/content/plagiarism/quota answers in the API's envelope,
 * `{ success, data: { providers, recommended_provider } }`. The page read
 * `providers` off the top level and crashed into the error boundary
 * ("Something Went Wrong") on every visit.
 */
const quotaBody = {
  success: true,
  data: {
    providers: [
      {
        provider: 'embedding',
        remaining_credits: -1,
        credits_per_check: 0.0001,
        daily_limit: -1,
        daily_used: 0,
        reset_time: null,
        is_available: true,
      },
    ],
    recommended_provider: 'embedding',
  },
  error: null,
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: unknown) =>
      String(url) === API_ENDPOINTS.content.plagiarismQuota
        ? new Response(JSON.stringify(quotaBody), { status: 200 })
        : new Response('{}', { status: 404 })
    )
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('PlagiarismPageClient quota', () => {
  it('shows the providers from the API envelope, with unlimited credits said in words', async () => {
    render(<PlagiarismPageClient />)

    expect(await screen.findByText('embedding')).toBeInTheDocument()
    expect(screen.getByText('Unlimited credits')).toBeInTheDocument()
    expect(screen.queryByText(/-1/)).toBeNull()
  })
})
