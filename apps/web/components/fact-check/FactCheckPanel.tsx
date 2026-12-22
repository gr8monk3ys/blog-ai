'use client'

import { useState } from 'react'
import { cn } from '../../lib/cn'
import type { FactCheckResult, VerificationStatus } from '../../types/factCheck'

const STATUS: Record<VerificationStatus, { label: string; tone: string }> = {
  verified: { label: 'Verified', tone: 'text-success' },
  unverified: { label: 'Unverified', tone: 'text-foreground' },
  contradicted: { label: 'Contradicted', tone: 'text-mark' },
}

/**
 * Every claim the checker found, marked the way a proofreader would: a claim
 * a source disagrees with, or nobody backs, gets the wavy query line. Open a
 * claim for the reason and its sources.
 */
export default function FactCheckPanel({ result }: { result: FactCheckResult }) {
  const [openClaim, setOpenClaim] = useState<number | null>(null)

  return (
    <section aria-labelledby="fact-check-heading" className="sheet p-5 sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h3 id="fact-check-heading" className="text-card-title">
          Fact Check
        </h3>
        <p className="font-bold">{Math.round(result.overall_confidence * 100)}% confident</p>
      </div>

      <ul className="mt-2 flex flex-wrap gap-x-5 font-semibold">
        <li className="text-success">{result.verified_count} verified</li>
        <li>{result.unverified_count} unverified</li>
        <li className={result.contradicted_count > 0 ? 'text-mark' : undefined}>
          {result.contradicted_count} contradicted
        </li>
      </ul>

      {result.summary && <p className="mt-3 max-w-[65ch] text-muted-foreground">{result.summary}</p>}

      {result.claims.length > 0 && (
        <ol className="mt-5 border-t border-border">
          {result.claims.map((claim, idx) => {
            const status = STATUS[claim.status]
            const open = openClaim === idx
            return (
              <li key={`${idx}-${claim.text}`} className="border-b border-border">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenClaim(open ? null : idx)}
                  className="grid w-full gap-x-6 gap-y-1 py-3 text-left hover:bg-muted sm:grid-cols-[1fr_auto]"
                >
                  <span className={cn('leading-relaxed', claim.status !== 'verified' && 'proof-query')}>
                    {claim.text}
                  </span>
                  <span className={cn('font-semibold', status.tone)}>{status.label}</span>
                </button>
                {open && (
                  <div className="max-w-[65ch] space-y-2 pb-4">
                    {claim.explanation && <p>{claim.explanation}</p>}
                    <p className="text-muted-foreground">
                      {Math.round(claim.confidence * 100)}% sure of this one.
                    </p>
                    {claim.supporting_sources.length > 0 && (
                      <ul className="space-y-1">
                        {claim.supporting_sources.map((source) => (
                          <li key={source} className="break-words text-muted-foreground">
                            {source}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
