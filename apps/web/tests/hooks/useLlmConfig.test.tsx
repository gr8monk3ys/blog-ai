import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const { mockApiFetch } = vi.hoisted(() => ({ mockApiFetch: vi.fn() }))

vi.mock('../../lib/api', () => ({
  API_ENDPOINTS: { config: { llm: '/api/config/llm' } },
  apiFetch: mockApiFetch,
}))

import { useLlmConfig } from '../../hooks/useLlmConfig'

describe('useLlmConfig fallback providers', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    mockApiFetch.mockReset()
  })

  it('does not offer Gemini when the backend is unreachable and Gemini is not configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_LLM_GEMINI', '')
    mockApiFetch.mockRejectedValue(new Error('offline'))

    const { result } = renderHook(() => useLlmConfig())
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.availableProviders).not.toContain('gemini')
    expect(result.current.availableProviders[0]).toBe('anthropic')
  })

  it('keeps Gemini in the fallback once its flag is on', async () => {
    vi.stubEnv('NEXT_PUBLIC_LLM_GEMINI', 'true')
    mockApiFetch.mockRejectedValue(new Error('offline'))

    const { result } = renderHook(() => useLlmConfig())
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.availableProviders).toContain('gemini')
  })

  it('trusts the providers the backend reports', async () => {
    vi.stubEnv('NEXT_PUBLIC_LLM_GEMINI', '')
    mockApiFetch.mockResolvedValue({
      default_provider: 'anthropic',
      available_providers: ['anthropic', 'openai'],
    })

    const { result } = renderHook(() => useLlmConfig())
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.availableProviders).toEqual(['anthropic', 'openai'])
  })
})
