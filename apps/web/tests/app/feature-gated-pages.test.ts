import { afterEach, describe, expect, it, vi } from 'vitest'
import { notFound } from 'next/navigation'

vi.mock('../../lib/clerk-auth', () => ({ getClerkUserIdOrNull: async () => 'user_1' }))
vi.mock('../../app/images/ImageGenerationPage', () => ({ default: () => null }))
vi.mock('../../app/social/SocialPageClient', () => ({ default: () => null }))
vi.mock('../../app/knowledge/KnowledgePage', () => ({ default: () => null }))

import ImagesPage from '../../app/images/page'
import SocialPage from '../../app/social/page'
import KnowledgeBaseRoute from '../../app/knowledge/page'

/**
 * The header hides Images, Social and Knowledge Base while their feature flag
 * is off, but the pages themselves still opened by URL and failed on the first
 * request the API refused. A page whose feature is off is a 404, like the link.
 */
const pages = [
  { path: '/images', flag: 'NEXT_PUBLIC_FEATURE_IMAGE_GENERATION', render: ImagesPage },
  { path: '/social', flag: 'NEXT_PUBLIC_FEATURE_SOCIAL_POSTING', render: SocialPage },
  { path: '/knowledge', flag: 'NEXT_PUBLIC_ENABLE_KNOWLEDGE_BASE', render: KnowledgeBaseRoute },
]

afterEach(() => {
  vi.unstubAllEnvs()
  vi.mocked(notFound).mockClear()
})

describe.each(pages)('$path', ({ flag, render }) => {
  it('is not found while its feature is off', async () => {
    vi.stubEnv(flag, '')
    vi.mocked(notFound).mockImplementationOnce(() => {
      throw new Error('NEXT_NOT_FOUND')
    })

    await expect(render()).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('renders while its feature is on', async () => {
    vi.stubEnv(flag, 'true')

    await expect(render()).resolves.toBeTruthy()
    expect(notFound).not.toHaveBeenCalled()
  })
})
