'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { API_ENDPOINTS } from '../../lib/api'
import { saveVoiceSample } from '../../lib/voice-sample'

const SAMPLE_MIN = 200
const SAMPLE_MAX = 4000
const DRAFT_MIN = 200
const DRAFT_MAX = 6000
const PASS = 70

export interface VoiceCheckResult {
  overall: number
  tone: number
  vocabulary: number
  style: number
  deviations: string[]
  suggestions: string[]
  checks_left_today: number
}

type State =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'done'; result: VoiceCheckResult }
  | { kind: 'error'; message: string }

const ROWS: Array<{ key: 'tone' | 'vocabulary' | 'style'; label: string; measures: string }> = [
  { key: 'tone', label: 'Tone', measures: 'how confident, warm, formal or playful it reads' },
  { key: 'vocabulary', label: 'Vocabulary', measures: 'word length, range and the words you reach for' },
  { key: 'style', label: 'Structure', measures: 'sentence length, formality and rhythm' },
]

function errorMessage(status: number, detail: unknown): string {
  if (typeof detail === 'string' && detail) return detail
  if (status === 422) return 'Both boxes need at least 200 characters of real writing.'
  if (status === 429) return "That's today's free checks. Sign up to keep checking drafts."
  return "The check didn't finish. Try again in a minute."
}

/** Counts up to `value` with an exponential ease-out; jumps straight there under reduced motion. */
function useCountUp(value: number | null): number | null {
  const [shown, setShown] = useState<number | null>(value)
  useEffect(() => {
    if (value === null) {
      setShown(null)
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value)
      return
    }
    const start = performance.now()
    const duration = 900
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      setShown(Math.round(value * (1 - Math.pow(2, -10 * t))))
      if (t < 1) frame = requestAnimationFrame(tick)
      else setShown(value)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return shown
}

/** The score as a spec sheet. Before a check every value reads "—". */
function SpecSheet({ overall, result }: { overall: number | null; result: VoiceCheckResult | null }) {
  return (
    <>
      <p
        data-voice="display"
        className="font-display tabular-nums text-[clamp(4.5rem,10vw,7.5rem)] font-extrabold leading-[0.85] tracking-[-0.04em]"
      >
        {overall ?? <span className="text-field-foreground/40">—</span>}
        <span className="ml-1 align-top text-[0.3em] font-bold tracking-normal">/100</span>
      </p>
      <p className="label-mono mt-2 text-field-foreground/80">
        {result ? 'Fit against your sample' : 'Your score appears here'}
      </p>
      <dl className="mt-5 border-t border-field-foreground">
        {ROWS.map((row) => {
          const value = result ? result[row.key] : null
          return (
            <div
              key={row.key}
              className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-4 border-b border-field-foreground/40 py-3"
            >
              <dt>
                <span className="font-semibold">{row.label}</span>
                <span className="block text-sm text-field-foreground/75">{row.measures}</span>
              </dt>
              <dd className="text-2xl font-bold tabular-nums">{value ?? '—'}</dd>
              <dd className="label-mono w-12 text-right text-field-foreground">
                {value === null ? '' : value >= PASS ? 'Pass' : 'Off'}
              </dd>
            </div>
          )
        })}
      </dl>
    </>
  )
}

export default function VoiceCheck({ signUpHref }: { signUpHref: string }): React.ReactElement {
  const id = useId()
  const router = useRouter()
  const [sample, setSample] = useState('')
  const [draft, setDraft] = useState('')
  const [state, setState] = useState<State>({ kind: 'idle' })
  const resultRef = useRef<HTMLDivElement>(null)

  const result = state.kind === 'done' ? state.result : null
  const overall = useCountUp(result?.overall ?? null)

  useEffect(() => {
    if (result) resultRef.current?.focus()
  }, [result])

  const sampleShort = sample.trim().length < SAMPLE_MIN
  const draftShort = draft.trim().length < DRAFT_MIN

  async function check() {
    if (sampleShort || draftShort) {
      setState({ kind: 'error', message: 'Both boxes need at least 200 characters of real writing.' })
      return
    }
    setState({ kind: 'checking' })
    try {
      const response = await fetch(API_ENDPOINTS.publicVoiceCheck, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sample: sample.trim(), draft: draft.trim() }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        setState({ kind: 'error', message: errorMessage(response.status, body?.detail) })
        return
      }
      setState({ kind: 'done', result: body as VoiceCheckResult })
    } catch {
      setState({ kind: 'error', message: "The check couldn't reach Blog AI. Check your connection and try again." })
    }
  }

  function keepVoice() {
    saveVoiceSample(sample.trim())
    router.push(signUpHref)
  }

  const fieldClass =
    'mt-2 block w-full resize-y border border-field-foreground/70 bg-field-foreground px-3 py-2.5 text-base leading-relaxed text-field placeholder:text-field/85 focus:outline-2 focus:outline-offset-2 focus:outline-field-foreground'

  return (
    <div className="flex h-full flex-col bg-field p-6 text-field-foreground sm:p-8">
      <h2 className="text-section-title">1.1&ensp;Check a draft against your voice</h2>
      <p className="mt-3 max-w-prose text-field-foreground/85">
        Free, no account. Paste something you wrote, then the draft you want to check.
      </p>

      {result ? (
        <div ref={resultRef} tabIndex={-1} className="mt-6 flex flex-1 flex-col outline-hidden" aria-live="polite">
          <SpecSheet overall={overall} result={result} />
          {result.suggestions.length > 0 ? (
            <ul className="mt-4 space-y-1 text-sm text-field-foreground/90">
              {result.suggestions.slice(0, 3).map((s) => (
                <li key={s}>— {s}</li>
              ))}
            </ul>
          ) : null}
          <div className="mt-auto flex flex-col items-start gap-2 pt-6">
            <button
              type="button"
              onClick={keepVoice}
              className="inline-flex h-12 w-full items-center justify-center whitespace-nowrap bg-field-foreground px-6 font-semibold text-field transition-colors hover:bg-foreground hover:text-background sm:w-auto"
            >
              Save this voice — 3 posts free
            </button>
            <button
              type="button"
              onClick={() => setState({ kind: 'idle' })}
              className="ink-underline py-2 font-semibold"
            >
              Check another draft
            </button>
          </div>
          <p className="mt-3 text-sm text-field-foreground/75">
            {result.checks_left_today} free {result.checks_left_today === 1 ? 'check' : 'checks'} left today.
          </p>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void check()
          }}
          className="mt-6 flex flex-1 flex-col" noValidate>
          <label htmlFor={`${id}-sample`} className="flex items-baseline justify-between font-semibold">
            Your writing
            <span className="label-mono text-field-foreground/80">
              {sample.trim().length}/{SAMPLE_MIN}+
            </span>
          </label>
          <textarea
            id={`${id}-sample`}
            value={sample}
            onChange={(e) => setSample(e.target.value)}
            maxLength={SAMPLE_MAX}
            rows={5}
            placeholder="A few paragraphs from a post, newsletter or page you wrote yourself."
            className={fieldClass}
          />
          <label htmlFor={`${id}-draft`} className="mt-5 flex items-baseline justify-between font-semibold">
            The draft to check
            <span className="label-mono text-field-foreground/80">
              {draft.trim().length}/{DRAFT_MIN}+
            </span>
          </label>
          <textarea
            id={`${id}-draft`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={DRAFT_MAX}
            rows={4}
            placeholder="An AI draft, a freelancer's draft, anything you're about to publish."
            className={fieldClass}
          />
          {state.kind === 'error' ? (
            <p role="alert" className="mt-4 border border-field-foreground px-3 py-2 font-semibold">
              {state.message}
            </p>
          ) : null}
          <div className="pt-6">
            <button
              type="submit"
              disabled={state.kind === 'checking'}
              className="inline-flex h-12 w-full items-center justify-center bg-field-foreground px-6 font-semibold text-field transition-colors hover:bg-foreground hover:text-background disabled:cursor-wait disabled:opacity-80 sm:w-auto"
            >
              {state.kind === 'checking' ? 'Measuring tone, vocabulary and structure…' : 'Score the draft'}
            </button>
          </div>
          <div className="mt-8" aria-hidden="true">
            <SpecSheet overall={null} result={null} />
          </div>
        </form>
      )}
    </div>
  )
}
