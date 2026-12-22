'use client'

import { useState } from 'react'
import ContentScore, { ContentScoreResult } from './ContentScore'
import { Working } from '../ui/Working'

export interface ContentVariation {
  id: string
  content: string
  label: string
  temperature: number
  prompt_style: string
  scores?: ContentScoreResult | null
}

interface VariationCompareProps {
  variations: ContentVariation[]
  isLoading?: boolean
  onSelect?: (variation: ContentVariation) => void
  selectedId?: string | null
}

const STYLE_NAMES: Record<string, string> = {
  standard: 'Balanced',
  creative: 'Livelier',
  concise: 'Shorter',
}

function VariationSheet({
  variation,
  isSelected,
  onSelect,
}: {
  variation: ContentVariation
  isSelected: boolean
  onSelect: () => void
}) {
  const [showScores, setShowScores] = useState(false)

  return (
    <li className={`sheet flex flex-col ${isSelected ? 'outline-3 outline-foreground' : ''}`}>
      <div className="flex items-baseline justify-between gap-3 border-b border-border px-5 py-3">
        <h4 className="font-bold">
          {variation.label}. {STYLE_NAMES[variation.prompt_style] ?? variation.prompt_style}
        </h4>
        {variation.scores && (
          <button
            type="button"
            aria-expanded={showScores}
            onClick={() => setShowScores((open) => !open)}
            className="label-link"
          >
            Score {Math.round(variation.scores.overall_score)}
          </button>
        )}
      </div>
      {showScores && variation.scores && (
        <ContentScore scores={variation.scores} showDetails={false} />
      )}
      <p className="max-h-80 flex-1 overflow-y-auto px-5 py-4 leading-relaxed break-words whitespace-pre-wrap">
        {variation.content}
      </p>
      <div className="px-5 pb-5">
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={isSelected}
          className={`h-11 w-full rounded-xs ${isSelected ? 'cta-primary' : 'cta-secondary'}`}
        >
          {isSelected ? 'Using this one' : `Use version ${variation.label}`}
        </button>
      </div>
    </li>
  )
}

/** The versions side by side, whole, so you choose by reading them. */
export default function VariationCompare({
  variations,
  isLoading = false,
  onSelect,
  selectedId,
}: VariationCompareProps) {
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null)
  const effectiveSelectedId = selectedId ?? internalSelectedId

  if (isLoading) return <Working label="Writing the versions…" />
  if (variations.length === 0) return null

  return (
    <section aria-labelledby="versions-heading">
      <h3 id="versions-heading" className="text-card-title">
        {variations.length} versions. Pick the one that sounds like you.
      </h3>
      <ul className="mt-4 grid gap-4 xl:grid-cols-2">
        {variations.map((variation) => (
          <VariationSheet
            key={variation.id}
            variation={variation}
            isSelected={effectiveSelectedId === variation.id}
            onSelect={() => {
              setInternalSelectedId(variation.id)
              onSelect?.(variation)
            }}
          />
        ))}
      </ul>
    </section>
  )
}
