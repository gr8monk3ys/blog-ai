import type { BlogGenerationResponse } from '../types/content'
import type { StageEvent, StageName, StageProgress } from '../types/stages'
import { API_ENDPOINTS, ApiError, apiFetchWithRetry, apiStreamWithRetry } from './api'

/** Body of POST /generate-blog (BlogGenerationRequest in apps/api/app/models/requests.py). */
export interface BlogPostRequest {
  topic: string
  keywords: string[]
  tone?: string
  research: boolean
  provider_type: string
  proofread: boolean
  humanize: boolean
  seo_optimize: boolean
  fact_check: boolean
  conversation_id: string
  brand_profile_id?: string
}

interface ServerSentEvent {
  event: string
  data: unknown
}

function parseEvent(block: string): ServerSentEvent | null {
  let event = 'message'
  let data = ''
  for (const line of block.split('\n')) {
    if (line.startsWith('event: ')) event = line.slice(7)
    if (line.startsWith('data: ')) data += line.slice(6)
  }
  // A block without data is the server's keep-alive comment.
  return data ? { event, data: JSON.parse(data) } : null
}

/**
 * The events of a text/event-stream response, each one as soon as it has arrived.
 * A connection that breaks ends them, like one that is closed.
 */
async function* readServerSentEvents(response: Response): AsyncGenerator<ServerSentEvent> {
  if (!response.body) return
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }))
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      const blocks = buffer.split('\n\n')
      buffer = blocks.pop() ?? ''
      for (const block of blocks) {
        const event = parseEvent(block)
        if (event) yield event
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}

function applyStage(stages: StageProgress[], event: StageEvent): StageProgress[] {
  return stages.map((stage) => (stage.stage === event.stage ? event : stage))
}

/**
 * Generate a post, calling `onProgress` with every stage each time one changes.
 *
 * Opening the request is retried like any other generation call. Once the
 * writing has started it is not: a second try would write, and bill, the post again.
 */
export async function generateBlogPost(
  request: BlogPostRequest,
  onProgress: (stages: StageProgress[]) => void
): Promise<BlogGenerationResponse> {
  const init: RequestInit = { method: 'POST', body: JSON.stringify(request) }

  let response: Response
  try {
    response = await apiStreamWithRetry(API_ENDPOINTS.generateBlogStream, init)
  } catch (err) {
    // The web app and the API are deployed separately. An API from before this
    // endpoint answers 404, and still writes the post without saying how far it is.
    if (err instanceof ApiError && err.status === 404) {
      return apiFetchWithRetry<BlogGenerationResponse>(API_ENDPOINTS.generateBlog, init)
    }
    throw err
  }

  let stages: StageProgress[] = []
  for await (const { event, data } of readServerSentEvents(response)) {
    if (event === 'complete') return data as BlogGenerationResponse
    if (event === 'error') {
      const { status, detail } = data as { status: number; detail: unknown }
      const message = typeof detail === 'string' ? detail : 'Failed to generate content. Please try again.'
      throw new ApiError(message, status, detail)
    }
    if (event === 'plan') {
      const plan = data as { stages: StageName[] }
      stages = plan.stages.map((stage) => ({ stage, status: 'waiting' }))
    }
    if (event === 'stage') stages = applyStage(stages, data as StageEvent)
    onProgress(stages)
  }
  // Vercel cuts a request off after 300 seconds (maxDuration in vercel.json).
  throw new Error(
    'The connection dropped before the post was finished. Please try again. If it keeps happening, turn off an extra pass: a post that takes more than five minutes is cut off.'
  )
}
