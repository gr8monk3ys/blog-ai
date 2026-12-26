/**
 * A local stand-in for the OpenAI chat API, so the purchase test can generate
 * drafts without an OpenAI key or a token spent. The API reaches it through
 * OPENAI_BASE_URL, which the openai SDK reads when no base_url is passed.
 *
 *   bun e2e/purchase/mock-llm.ts <port>
 *
 * It answers every chat completion with plain prose, except an outline or
 * FAQ request, which gets the lines that parser expects.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

const OUTLINE = [
  '# Introduction',
  '# Why a Test Purchase Beats a Checklist',
  '# What Stripe Test Mode Charges (Nothing)',
  '# Conclusion',
].join('\n')

const PROSE =
  'A purchase test walks the same path a customer takes, with test cards instead of money. ' +
  'It signs up, pays, cancels and refunds, and it says plainly which step broke.'

interface ChatBody {
  messages?: Array<{ content?: unknown }>
  stream?: boolean
}

// Numbered Q/A pairs, as the FAQ parser reads them; more than any request asks for.
const FAQS = Array.from(
  { length: 10 },
  (_, i) =>
    `Q${i + 1}: Does test question ${i + 1} cost anything?\nA${i + 1}: No. Test mode moves no money.`,
).join('\n\n')

function replyFor(body: ChatBody): string {
  const prompt = (body.messages ?? []).map((m) => String(m.content ?? '')).join('\n')
  if (prompt.includes('FAQ entries')) return FAQS
  if (prompt.includes('# Introduction') && prompt.includes('# Conclusion')) return OUTLINE
  return PROSE
}

function completion(content: string) {
  return {
    id: 'chatcmpl-purchase-test',
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: 'purchase-test-mock',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  }
}

function streamChunks(content: string): string {
  const chunk = (delta: object, finish: string | null) =>
    `data: ${JSON.stringify({
      id: 'chatcmpl-purchase-test',
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model: 'purchase-test-mock',
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`
  return chunk({ role: 'assistant', content }, null) + chunk({}, 'stop') + 'data: [DONE]\n\n'
}

function handle(req: IncomingMessage, res: ServerResponse) {
  let raw = ''
  req.on('data', (part: Buffer) => (raw += part.toString()))
  req.on('end', () => {
    if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
      res.writeHead(404, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: `mock LLM has no ${req.method} ${req.url}` } }))
      return
    }
    const body = (raw ? JSON.parse(raw) : {}) as ChatBody
    const content = replyFor(body)
    if (body.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(streamChunks(content))
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(completion(content)))
  })
}

const port = Number(process.argv[2])
if (!Number.isInteger(port) || port <= 0) {
  console.error('usage: bun e2e/purchase/mock-llm.ts <port>')
  process.exit(2)
}
createServer(handle).listen(port, '127.0.0.1', () => {
  console.log(`mock LLM on http://127.0.0.1:${port}/v1`)
})
