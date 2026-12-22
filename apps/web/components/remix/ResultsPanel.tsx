'use client'

import React, { useCallback } from 'react'
import type { RemixedContent, ContentFormatInfo } from '@/types/remix'
import { QualityBadge } from './QualityBadge'
import { ContentRenderer } from './ContentRenderer'

interface ResultsPanelProps {
  results: RemixedContent[]
  formats: ContentFormatInfo[]
  selectedResult: RemixedContent | null
  onSelectResult: (result: RemixedContent) => void
}

function ResultsPanelComponent({
  results,
  formats,
  selectedResult,
  onSelectResult,
}: ResultsPanelProps) {
  const handleCopyJson = useCallback(() => {
    if (selectedResult) {
      navigator.clipboard.writeText(
        JSON.stringify(selectedResult.content, null, 2)
      )
    }
  }, [selectedResult])

  const handleCopyText = useCallback(() => {
    if (selectedResult) {
      const content = selectedResult.content as Record<string, unknown>
      const text = Object.values(content)
        .filter((v) => typeof v === 'string')
        .join('\n\n')
      navigator.clipboard.writeText(text)
    }
  }, [selectedResult])

  if (results.length === 0) {
    return (
      <div>
        <h2 className="text-card-title">No remixes yet</h2>
        <p className="mt-2">
          Paste a post, pick the formats you want, and each version appears here as its own sheet.
        </p>
      </div>
    )
  }

  return (
    <section className="sheet" aria-label="Remixed versions">
      <div role="group" aria-label="Version" className="flex flex-wrap gap-1 border-b border-border p-3">
        {results.map((result) => {
          const isActive = selectedResult?.format === result.format
          const formatInfo = formats.find((f) => f.format === result.format)

          return (
            <button
              key={result.format}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelectResult(result)}
              className={`flex min-h-11 items-baseline gap-2 rounded-xs px-3 py-2 font-semibold ${
                isActive ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
              }`}
            >
              {formatInfo?.name || result.format}
              <QualityBadge score={result.quality_score} />
            </button>
          )
        })}
      </div>

      {selectedResult && (
        <div className="p-5 sm:p-8">
          <ContentRenderer result={selectedResult} />

          <dl className="mt-8 flex flex-wrap gap-x-8 gap-y-3 border-t border-border pt-5 text-sm">
            {Object.entries(selectedResult.quality_score)
              .filter(([key]) => key !== 'overall')
              .map(([key, value]) => (
                <div key={key}>
                  <dt className="text-muted-foreground capitalize">{key.replace('_', ' ')}</dt>
                  <dd className="font-semibold tabular-nums">
                    {Math.round((value as number) * 100)}%
                  </dd>
                </div>
              ))}
          </dl>
          <p className="mt-3 text-sm text-muted-foreground">
            {selectedResult.word_count} words, {selectedResult.character_count} characters
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={handleCopyText} className="cta-primary h-11 rounded-xs px-5">
              Copy text
            </button>
            <button type="button" onClick={handleCopyJson} className="cta-secondary h-11 rounded-xs px-5">
              Copy as JSON
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

export const ResultsPanel = React.memo(ResultsPanelComponent)
