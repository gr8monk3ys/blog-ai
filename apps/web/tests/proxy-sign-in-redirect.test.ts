// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { NextFetchEvent } from 'next/dist/server/web/spec-extension/fetch-event'

/**
 * A signed-out visitor who opens a protected page (a tool, a template) has to
 * land on this app's own /sign-in page, not on Clerk's hosted Account Portal.
 * Unlike `proxy.test.ts`, this runs Clerk's real middleware: a production
 * publishable key for a made-up Frontend API host, and a request with no
 * session cookies, which Clerk resolves as signed out without any network call.
 */

const ORIGIN = 'https://blog.example.test'
const FRONTEND_API = 'clerk.blog.example.test'

async function loadProxy() {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv(
    'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY',
    `pk_live_${Buffer.from(`${FRONTEND_API}$`).toString('base64')}`,
  )
  vi.stubEnv('CLERK_SECRET_KEY', 'sk_live_test_only_not_a_real_key')
  vi.resetModules()
  return (await import('../proxy')).default
}

function pageRequest(path: string) {
  return new NextRequest(new URL(path, ORIGIN), {
    headers: { accept: 'text/html', 'sec-fetch-dest': 'document' },
  })
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('signed-out visitor on a protected page', () => {
  it.each(['/tools/blog-post-generator', '/templates', '/history'])(
    'is sent to the app sign-in page for %s, with a way back',
    async (path) => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      const proxy = await loadProxy()
      const req = pageRequest(path)
      const event = new NextFetchEvent({ request: req, page: path, context: undefined })
      const res = await proxy(req, event)

      expect(res.status).toBe(307)
      const location = new URL(res.headers.get('location') ?? '', ORIGIN)
      expect(location.origin).toBe(ORIGIN)
      expect(location.pathname).toBe('/sign-in')
      const back = new URL(location.searchParams.get('redirect_url') ?? '', ORIGIN)
      expect(back.href).toBe(new URL(path, ORIGIN).href)
    },
  )
})
