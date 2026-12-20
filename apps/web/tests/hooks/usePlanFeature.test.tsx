import { fromPartial } from '@total-typescript/shoehorn'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { usePlanFeature, type PlanFeature } from '../../hooks/usePlanFeature'

vi.mock('../../lib/api', () => ({
  API_ENDPOINTS: { usage: { features: 'http://api.test/api/v1/usage/features' } },
  getDefaultHeaders: vi.fn().mockResolvedValue({ Authorization: 'Bearer t' }),
}))

function Probe({ feature }: { feature: PlanFeature }): JSX.Element {
  return <span data-testid="access">{usePlanFeature(feature)}</span>
}

function respondWith(features: string[]): void {
  vi.mocked(global.fetch).mockResolvedValue(
    fromPartial<Response>({ ok: true, json: () => Promise.resolve({ features_enabled: features }) }),
  )
}

describe('usePlanFeature', () => {
  beforeEach(() => {
    vi.mocked(global.fetch).mockReset()
  })

  it('asks the API which features the plan has, with the auth headers', async () => {
    respondWith(['blog_generation', 'export_formats'])
    render(<Probe feature="export_formats" />)

    await waitFor(() => expect(screen.getByTestId('access')).toHaveTextContent('included'))
    expect(global.fetch).toHaveBeenCalledWith(
      'http://api.test/api/v1/usage/features',
      expect.objectContaining({ headers: { Authorization: 'Bearer t' } }),
    )
  })

  it('is locked when the plan lacks the feature (Free)', async () => {
    respondWith(['blog_generation', 'basic_tools'])
    render(<Probe feature="book_generation" />)

    await waitFor(() => expect(screen.getByTestId('access')).toHaveTextContent('locked'))
  })

  it('stays usable when the lookup fails, since the API still enforces the plan', async () => {
    vi.mocked(global.fetch).mockRejectedValue(new Error('offline'))
    render(<Probe feature="export_formats" />)

    await waitFor(() => expect(screen.getByTestId('access')).toHaveTextContent('included'))
  })

  it('is checking until the API answers', () => {
    vi.mocked(global.fetch).mockReturnValue(new Promise(() => {}))
    render(<Probe feature="export_formats" />)

    expect(screen.getByTestId('access')).toHaveTextContent('checking')
  })
})
