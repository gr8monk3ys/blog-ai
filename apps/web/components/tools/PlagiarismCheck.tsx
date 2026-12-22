'use client'

import type { PlagiarismCheckResult } from '../../types/plagiarism'

const RISK: Record<string, string> = {
  none: 'No copying found',
  low: 'Very little overlap',
  moderate: 'Some overlap',
  high: 'A lot of overlap',
  critical: 'Mostly copied',
}

export default function PlagiarismCheck({
  result,
  loading,
  error,
  onRun,
}: {
  result: PlagiarismCheckResult | null
  loading: boolean
  error: string | null
  onRun: (opts?: { skipCache?: boolean }) => void
}) {
  const sources = result?.matching_sources || []
  const bad = result?.risk_level === 'high' || result?.risk_level === 'critical'

  return (
    <section aria-labelledby="originality-heading" className="sheet p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 id="originality-heading" className="text-card-title">
            Is it original?
          </h3>
          <p className="mt-1 text-muted-foreground">
            Look for the same sentences elsewhere on the web before you publish.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onRun({ skipCache: Boolean(result) })}
          disabled={loading}
          className="cta-secondary h-11 rounded-xs px-5"
        >
          {loading ? 'Checking…' : result ? 'Check again' : 'Check it'}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-4 font-semibold text-destructive">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-5 border-t border-border pt-4">
          <p className="text-lg">
            <strong className={bad ? 'text-mark' : undefined}>
              {RISK[result.risk_level] ?? `Risk: ${result.risk_level}`}.
            </strong>{' '}
            {Math.round(result.original_percentage)}% of it is original.
          </p>
          {sources.length > 0 ? (
            <ul className="mt-3">
              {sources.slice(0, 5).map((source) => (
                <li key={source.url} className="border-t border-border py-3">
                  <div className="flex items-baseline justify-between gap-4">
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="min-w-0 truncate font-semibold underline underline-offset-4"
                    >
                      {source.title || source.url}
                    </a>
                    <span className="shrink-0 font-bold tabular-nums">
                      {Math.round(source.similarity_percentage)}%
                    </span>
                  </div>
                  {source.matched_text && <p className="proof-query mt-1">{source.matched_text}</p>}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </section>
  )
}
