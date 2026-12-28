import { beforeEach, describe, expect, it, vi } from 'vitest'
import { API_ENDPOINTS, ApiError } from '../../lib/api'
import { generateBlogPost, type BlogPostRequest } from '../../lib/blog-stream'

const REQUEST: BlogPostRequest = {
  topic: 'Bread',
  keywords: [],
  research: true,
  provider_type: 'openai',
  proofread: false,
  humanize: false,
  seo_optimize: false,
  fact_check: false,
  conversation_id: 'c',
}

const RESULT = { success: true, type: 'blog', content: { title: 'Bread — a guide' } }

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

/** A stream sent in chunks of `size` bytes, so events and characters are cut anywhere. */
function streamOf(text: string, size = 7): Response {
  const bytes = new TextEncoder().encode(text)
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size))
      controller.close()
    },
  })
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
}

describe('generateBlogPost', () => {
  const fetchMock = vi.mocked(global.fetch)

  beforeEach(() => {
    fetchMock.mockReset()
  })

  it('reports every stage as it changes, then returns the post', async () => {
    fetchMock.mockResolvedValueOnce(
      streamOf(
        sse('plan', { stages: ['research', 'sections'] }) +
          sse('stage', { stage: 'research', status: 'started' }) +
          ': still writing\n\n' +
          sse('stage', { stage: 'research', status: 'skipped', reason: 'Not set up.' }) +
          sse('stage', { stage: 'sections', status: 'started', current: 1, total: 2 }) +
          sse('complete', RESULT)
      )
    )
    const onProgress = vi.fn()

    await expect(generateBlogPost(REQUEST, onProgress)).resolves.toEqual(RESULT)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(API_ENDPOINTS.generateBlogStream)
    expect(onProgress.mock.calls.map(([stages]) => stages)).toEqual([
      [
        { stage: 'research', status: 'waiting' },
        { stage: 'sections', status: 'waiting' },
      ],
      [
        { stage: 'research', status: 'started' },
        { stage: 'sections', status: 'waiting' },
      ],
      [
        { stage: 'research', status: 'skipped', reason: 'Not set up.' },
        { stage: 'sections', status: 'waiting' },
      ],
      [
        { stage: 'research', status: 'skipped', reason: 'Not set up.' },
        { stage: 'sections', status: 'started', current: 1, total: 2 },
      ],
    ])
  })

  it('throws what the server reports while writing, with its status', async () => {
    fetchMock.mockResolvedValueOnce(
      streamOf(sse('plan', { stages: [] }) + sse('error', { status: 502, detail: 'Provider down' }))
    )

    const failure = await generateBlogPost(REQUEST, vi.fn()).catch((err: unknown) => err)

    expect(failure).toBeInstanceOf(ApiError)
    expect(failure).toMatchObject({ message: 'Provider down', status: 502 })
    // Writing it again would bill it again.
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('says so when the connection drops before the post is finished', async () => {
    fetchMock.mockResolvedValueOnce(streamOf(sse('plan', { stages: ['outline'] })))

    await expect(generateBlogPost(REQUEST, vi.fn())).rejects.toThrow(/connection dropped/i)
  })

  it('says the same when the browser reports the drop as a network error', async () => {
    let sent = false
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent) return controller.error(new TypeError('network error'))
        sent = true
        controller.enqueue(new TextEncoder().encode(sse('plan', { stages: ['outline'] })))
      },
    })
    fetchMock.mockResolvedValueOnce(new Response(body))
    const onProgress = vi.fn()

    await expect(generateBlogPost(REQUEST, onProgress)).rejects.toThrow(/connection dropped/i)
    expect(onProgress).toHaveBeenCalledTimes(1)
    // Writing it again would bill it again.
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('refuses like any request when the server refuses before writing', async () => {
    const refusal = { error: 'Daily quota exceeded', error_code: 'QUOTA_EXCEEDED' }
    fetchMock.mockResolvedValueOnce(Response.json(refusal, { status: 429 }))

    await expect(generateBlogPost(REQUEST, vi.fn())).rejects.toMatchObject({ status: 429, data: refusal })
  })

  it('still writes the post through an API that has no stream yet', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ detail: 'Not Found' }, { status: 404 }))
      .mockResolvedValueOnce(Response.json(RESULT))
    const onProgress = vi.fn()

    await expect(generateBlogPost(REQUEST, onProgress)).resolves.toEqual(RESULT)

    expect(fetchMock.mock.calls[1]?.[0]).toBe(API_ENDPOINTS.generateBlog)
    expect(onProgress).not.toHaveBeenCalled()
  })
})
