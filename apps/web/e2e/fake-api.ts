import { EventEmitter, on } from 'node:events'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { text } from 'node:stream/consumers'
import type { Page } from '@playwright/test'

const API = 'http://localhost:8000'

interface OpenStream {
  /** The request body the page sent. */
  request: Record<string, unknown>
  send: (event: string, data: unknown) => void
  end: () => void
  /** Cut the connection, as a server that is stopped halfway does. */
  drop: () => void
}

/**
 * A stand-in for the FastAPI server that a test drives step by step.
 *
 * It is a real HTTP server because `route.fulfill` can only answer all at once,
 * and what these tests check is that the page shows a stage before the next one
 * exists. `answers` maps the end of a path to the JSON to answer with; anything
 * else gets a body the usage check accepts.
 */
export async function startFakeApi(
  page: Page,
  answers: Record<string, unknown> = {},
  { streams = true } = {}
): Promise<{ stream: () => Promise<OpenStream> }> {
  // Streams are handed out in the order the page opened them.
  const opened = new EventEmitter()
  const inOrder = on(opened, 'stream')

  const open = (response: ServerResponse, body: string) => {
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    const stream: OpenStream = {
      request: JSON.parse(body) as Record<string, unknown>,
      send: (event, data) => response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
      end: () => response.end(),
      drop: () => response.destroy(),
    }
    opened.emit('stream', stream)
  }

  const server = createServer(async (request, response) => {
    response.setHeader('access-control-allow-origin', '*')
    response.setHeader('access-control-allow-headers', '*')
    const path = request.url ?? '/'
    const body = await text(request)
    if (request.method === 'OPTIONS') return response.writeHead(204).end()
    if (path.endsWith('/generate-blog/stream') && streams) return open(response, body)

    response.setHeader('content-type', 'application/json')
    if (path.endsWith('/generate-blog/stream')) return response.writeHead(404).end('{"detail":"Not Found"}')
    const answer = Object.entries(answers).find(([end]) => path.endsWith(end))
    return response.end(JSON.stringify(answer ? answer[1] : { has_quota: true }))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  page.once('close', () => server.close())

  const { port } = server.address() as AddressInfo
  await page.route(`${API}/**`, (route) =>
    route.continue({ url: route.request().url().replace(API, `http://127.0.0.1:${port}`) })
  )
  return { stream: async () => ((await inOrder.next()).value as [OpenStream])[0] }
}
