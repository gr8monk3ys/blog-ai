// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockAuth = vi.fn()
const mockDeleteUser = vi.fn()
const mockClerkEnabled = vi.fn()

vi.mock('@clerk/nextjs/server', () => ({
  auth: () => mockAuth(),
  clerkClient: async () => ({ users: { deleteUser: mockDeleteUser } }),
}))
vi.mock('../../../lib/clerk-auth', () => ({
  isClerkEnabled: () => mockClerkEnabled(),
}))

import { DELETE } from '../../../app/api/account/route'

const fetchMock = vi.fn()

describe('DELETE /api/account', () => {
  beforeEach(() => {
    mockClerkEnabled.mockReturnValue(true)
    mockAuth.mockResolvedValue({ userId: 'user_1', getToken: async () => 'session-token' })
    mockDeleteUser.mockResolvedValue({})
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('deletes the data first, then the sign-in account', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))

    const response = await DELETE()

    expect(response.status).toBe(200)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toMatch(/\/api\/v1\/account$/)
    expect(init).toMatchObject({
      method: 'DELETE',
      headers: { Authorization: 'Bearer session-token' },
    })
    expect(mockDeleteUser).toHaveBeenCalledWith('user_1')
  })

  it('keeps the sign-in account when the data could not be deleted', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 503 }))

    const response = await DELETE()

    expect(response.status).toBe(502)
    expect(mockDeleteUser).not.toHaveBeenCalled()
    expect(await response.text()).toContain('nothing was removed')
  })

  it('keeps the sign-in account when the API cannot be reached', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))

    const response = await DELETE()

    expect(response.status).toBe(502)
    expect(mockDeleteUser).not.toHaveBeenCalled()
  })

  it('says so when only the sign-in account delete failed', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))
    mockDeleteUser.mockRejectedValue(new Error('clerk down'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await DELETE()

    expect(response.status).toBe(502)
    expect(await response.text()).toContain('subscription are gone')
  })

  it('refuses a signed-out request', async () => {
    mockAuth.mockResolvedValue({ userId: null, getToken: async () => null })

    const response = await DELETE()

    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('is not available when accounts are off', async () => {
    mockClerkEnabled.mockReturnValue(false)

    const response = await DELETE()

    expect(response.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
