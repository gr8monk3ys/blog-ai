'use client'

import React, { memo } from 'react'
import { TrashIcon } from '@heroicons/react/24/outline'

interface SampleListItem {
  id: string
  title?: string
  word_count: number
  content_type: string
  is_analyzed: boolean
  quality_score: number
  is_primary_example: boolean
}

interface SamplesListProps {
  samples: SampleListItem[]
  onDelete: (sampleId: string) => void
}

function SamplesListComponent({ samples, onDelete }: SamplesListProps): React.ReactElement {
  return (
    <section className="sheet" aria-labelledby="samples-heading">
      <h2 id="samples-heading" className="text-card-title px-5 pt-5 sm:px-6 sm:pt-6">
        Samples{samples.length > 0 ? ` (${samples.length})` : ''}
      </h2>

      {samples.length === 0 ? (
        <p className="px-5 pt-1 pb-6 text-muted-foreground sm:px-6">
          None yet. Three or four pieces you would happily publish again is a good start.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border border-t border-border">
          {samples.map((sample) => {
            const name = sample.title || `Sample ${sample.id.slice(-4)}`
            return (
              <li key={sample.id} className="flex items-center justify-between gap-4 py-3 pr-3 pl-5 sm:pl-6">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{name}</p>
                  <p className="text-sm text-muted-foreground">
                    <span className="capitalize">{sample.content_type}</span>, {sample.word_count} words
                    {sample.is_analyzed && `, quality ${Math.round(sample.quality_score * 100)}%`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(sample.id)}
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-xs text-muted-foreground hover:bg-destructive-muted hover:text-destructive"
                  aria-label={`Delete ${name}`}
                >
                  <TrashIcon aria-hidden="true" className="size-5" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export const SamplesList = memo(SamplesListComponent)
export default SamplesList
