'use client'

import type { ErrorBody } from '@/types/api'
import { useState, useEffect } from 'react'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { Meter } from '../../components/ui/Meter'
import { Working } from '../../components/ui/Working'
import { API_ENDPOINTS, getDefaultHeaders } from '../../lib/api'
import { useToast } from '../../hooks/useToast'
import type {
  PlagiarismCheckResult,
  PlagiarismCheckResponse,
  PlagiarismProvider,
  PlagiarismQuotaResponse,
  ProviderQuota,
} from '../../types/plagiarism'
import { formatNumber } from '@/lib/format'

const RISK: Record<string, { label: string; fill: string }> = {
  none: { label: 'No risk', fill: 'bg-success' },
  low: { label: 'Low risk', fill: 'bg-success' },
  moderate: { label: 'Moderate risk', fill: 'bg-warning' },
  high: { label: 'High risk', fill: 'bg-destructive' },
  critical: { label: 'Critical risk', fill: 'bg-destructive' },
}

const PROVIDERS: { value: '' | PlagiarismProvider; label: string }[] = [
  { value: '', label: 'Pick for me' },
  { value: 'copyscape', label: 'Copyscape' },
  { value: 'originality', label: 'Originality.ai' },
  { value: 'embedding', label: 'Blog AI’s own comparison' },
]

export default function PlagiarismPageClient() {
  const [content, setContent] = useState('')
  const [title, setTitle] = useState('')
  const [provider, setProvider] = useState<'' | PlagiarismProvider>('')
  const [excludeUrls, setExcludeUrls] = useState<string[]>([])
  const [excludeUrlInput, setExcludeUrlInput] = useState('')
  const [skipCache, setSkipCache] = useState(false)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<PlagiarismCheckResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [quota, setQuota] = useState<PlagiarismQuotaResponse | null>(null)
  const { showToast, ToastComponent } = useToast()

  useEffect(() => {
    fetchQuota()
  }, [])

  async function fetchQuota() {
    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.content.plagiarismQuota, { headers })
      if (res.ok) {
        // The API wraps it: { success, data: { providers, recommended_provider } }.
        const body = (await res.json()) as { success?: boolean; data?: PlagiarismQuotaResponse | null }
        if (body.success && Array.isArray(body.data?.providers)) setQuota(body.data)
      }
    } catch {
      // Quota fetch is non-critical
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (content.length < 50) {
      showToast({ message: 'Content must be at least 50 characters.', variant: 'warning' })
      return
    }

    setLoading(true)
    setError(null)

    try {
      const headers = await getDefaultHeaders()
      const body: Record<string, unknown> = { content, skip_cache: skipCache }
      if (title) body.title = title
      if (provider) body.provider = provider
      if (excludeUrls.length > 0) body.exclude_urls = excludeUrls

      const res = await fetch(API_ENDPOINTS.content.checkPlagiarism, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as ErrorBody
        throw new Error(errData?.detail || errData?.error || `HTTP ${res.status}`)
      }

      const data = (await res.json()) as PlagiarismCheckResponse
      if (data.success && data.data) {
        setResult(data.data)
        showToast({ message: 'Plagiarism check complete.', variant: 'success' })
        fetchQuota()
      } else {
        setError(data.error || 'Check failed.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Plagiarism check failed.')
    } finally {
      setLoading(false)
    }
  }

  function addExcludeUrl() {
    const url = excludeUrlInput.trim()
    if (url && !excludeUrls.includes(url) && excludeUrls.length < 10) {
      setExcludeUrls((prev) => [...prev, url])
      setExcludeUrlInput('')
    }
  }

  function removeExcludeUrl(url: string) {
    setExcludeUrls(excludeUrls.filter((u) => u !== url))
  }

  const risk = result
    ? (RISK[result.risk_level] ?? { label: String(result.risk_level || 'Unknown risk'), fill: 'bg-muted-foreground' })
    : null
  const sources = result?.matching_sources || []

  return (
    <AppShell
      board
      top={
        <PageTop
          plain
          title="Plagiarism check"
          lead="See whether a draft reads too close to something already published, before you publish it."
        />
      }
    >
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8">
        <form onSubmit={handleSubmit} className="sheet space-y-5 p-5 sm:p-6">
          <div>
            <label htmlFor="plag-content" className="mb-1 block font-semibold">
              Your draft
            </label>
            <textarea
              name="plag-content"
              autoComplete="off"
              id="plag-content"
              aria-describedby="plag-content-hint"
              rows={12}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Paste the draft here…"
              className="input-field w-full rounded-xs px-3 py-2.5 text-base"
              required
              minLength={50}
            />
            <p id="plag-content-hint" className="mt-1 text-sm text-muted-foreground">
              {content.length < 50
                ? `${50 - content.length} more characters needed`
                : `${formatNumber(content.length)} characters, ready to check`}
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="plag-title" className="mb-1 block font-semibold">
                Title <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <input
                name="plag-title"
                autoComplete="off"
                id="plag-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-field h-11 w-full rounded-xs px-3 text-base"
              />
            </div>
            <div>
              <label htmlFor="plag-provider" className="mb-1 block font-semibold">
                Checked by
              </label>
              <select
                name="plag-provider"
                id="plag-provider"
                value={provider}
                onChange={(e) => setProvider(e.target.value as '' | PlagiarismProvider)}
                className="input-field h-11 w-full rounded-xs px-3 text-base"
              >
                {PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="plagiarism-exclude-urls" className="mb-1 block font-semibold">
              Pages to ignore <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <div className="flex gap-2">
              <input
                id="plagiarism-exclude-urls"
                name="excludeUrlInput"
                autoComplete="url"
                spellCheck={false}
                type="url"
                value={excludeUrlInput}
                onChange={(e) => setExcludeUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  addExcludeUrl()
                }}
                placeholder="https://example.com/your-original"
                className="input-field h-11 min-w-0 flex-1 rounded-xs px-3 text-base"
              />
              <button
                type="button"
                onClick={addExcludeUrl}
                disabled={excludeUrls.length >= 10}
                className="cta-secondary h-11 rounded-xs px-4"
              >
                Add
              </button>
            </div>
            {excludeUrls.length > 0 && (
              <ul className="mt-2">
                {excludeUrls.map((url) => (
                  <li key={url} className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate">{url}</span>
                    <button
                      type="button"
                      onClick={() => removeExcludeUrl(url)}
                      className="label-link"
                      aria-label={`Remove ${url}`}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              name="skipCache"
              type="checkbox"
              checked={skipCache}
              onChange={(e) => setSkipCache(e.target.checked)}
              className="size-5 accent-foreground"
            />
            Check again even if this text was checked before
          </label>

          <button
            type="submit"
            disabled={loading || content.length < 50}
            className="cta-primary h-12 rounded-xs px-7 text-base"
          >
            {loading ? 'Checking…' : result ? 'Check again' : 'Check draft'}
          </button>

          {quota && quota.providers.length > 0 && (
            <ul className="border-t border-border pt-4 text-sm text-muted-foreground">
              {quota.providers.map((pq: ProviderQuota) => (
                <li key={pq.provider} className="flex flex-wrap justify-between gap-x-4">
                  <span className="capitalize">{pq.provider}</span>
                  <span>
                    {pq.remaining_credits < 0
                      ? 'Unlimited credits'
                      : `${pq.remaining_credits} credits left`}
                  </span>
                  {pq.daily_limit > 0 && (
                    <span>
                      {pq.daily_used} of {pq.daily_limit} used today
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </form>

        <div aria-live="polite">
          {error ? (
            <p role="alert" className="border-l-4 border-destructive bg-card p-4 text-destructive">
              {error}
            </p>
          ) : loading ? (
            <Working label="Comparing your draft" />
          ) : result && risk ? (
            <section className="sheet p-5 sm:p-6" aria-label="Result">
              <p className="flex items-baseline gap-2">
                <span className="text-5xl font-extrabold tracking-tight tabular-nums">
                  {Math.round(result.overall_score)}%
                </span>
                <span className="text-muted-foreground">similar to other pages</span>
              </p>
              <Meter value={result.overall_score} fill={risk.fill} className="mt-3 h-3" />
              <p className="mt-3 font-semibold">{risk.label}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {Math.round(result.original_percentage)}% original,{' '}
                {formatNumber(result.total_words_checked)} words checked by{' '}
                <span className="capitalize">{result.provider}</span>
                {result.cached ? ', from an earlier check' : ''}.
              </p>

              {sources.length > 0 ? (
                <>
                  <h2 className="mt-6 border-t border-border pt-5 font-bold">
                    Where it matches ({sources.length})
                  </h2>
                  <ul className="mt-1 divide-y divide-border">
                    {sources.map((s, i) => (
                      <li key={`${s.url}-${i}`} className="py-4">
                        <div className="flex items-baseline justify-between gap-3">
                          <a
                            href={s.url}
                            target="_blank"
                            rel="noreferrer"
                            className="min-w-0 truncate font-semibold underline underline-offset-2"
                            title={s.title || s.url}
                          >
                            {s.title || s.url}
                          </a>
                          <span className="shrink-0 font-semibold tabular-nums">
                            {Math.round(s.similarity_percentage)}%
                          </span>
                        </div>
                        <p className="truncate text-sm text-muted-foreground">{s.url}</p>
                        {s.matched_text && (
                          <p className="mt-2 border-l-4 border-mark pl-3 leading-relaxed">
                            {s.matched_text}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                result.status === 'completed' && (
                  <p className="mt-5 border-t border-border pt-5">No matching pages found.</p>
                )
              )}
            </section>
          ) : (
            <div>
              <h2 className="text-card-title">The result goes here</h2>
              <p className="mt-2">
                You’ll see how much of the draft matches other pages, and the passages that do.
              </p>
            </div>
          )}
        </div>
      </div>

      <ToastComponent />
    </AppShell>
  )
}
