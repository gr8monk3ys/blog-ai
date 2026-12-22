import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

import TeamPageClient from '../../../app/team/TeamPageClient'

const mockApiFetch = vi.fn()

vi.mock('../../../components/SiteHeader', () => ({ default: () => <header /> }))

vi.mock('../../../lib/api', () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  API_ENDPOINTS: {
    organizations: {
      list: '/api/v1/organizations',
      create: '/api/v1/organizations',
      members: (id: string) => `/api/v1/organizations/${id}/members`,
      invites: (id: string) => `/api/v1/organizations/${id}/invites`,
    },
  },
}))

/**
 * The API's organization service is never initialised (it was written against
 * a Supabase-style client the app does not have), so every organizations
 * request is a 500. The page treated that as "no organizations yet" and
 * offered "New Organization", which could only fail.
 */
describe('TeamPageClient when the organizations API fails', () => {
  it('says team workspaces are unavailable instead of offering to create one', async () => {
    mockApiFetch.mockRejectedValue(new Error('An unexpected error occurred'))
    render(<TeamPageClient />)

    expect(await screen.findByText(/team workspaces aren.t available yet/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /new organization/i })).toBeNull()
  })
})
