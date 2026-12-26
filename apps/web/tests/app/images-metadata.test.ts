import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/clerk-auth', () => ({ getClerkUserIdOrNull: async () => null }))

import { metadata } from '../../app/images/page'

describe('/images metadata', () => {
  it('names no image provider the deployment does not run', () => {
    // It said "Powered by OpenAI and Stability AI" while drafts are written by
    // Claude and no image model is configured.
    const text = `${String(metadata.title)} ${metadata.description ?? ''}`
    expect(text).not.toMatch(/OpenAI|Stability/i)
    expect(metadata.description).toMatch(/Pro/)
  })
})
