'use client'

import React from 'react'
import type {
  ContentFormatId,
  ContentFormatInfo,
  RemixPreviewResponse,
} from '@/types/remix'

interface FormatSelectorProps {
  formats: ContentFormatInfo[]
  selectedFormats: ContentFormatId[]
  previews: Map<ContentFormatId, RemixPreviewResponse>
  isTransforming: boolean
  onToggleFormat: (formatId: ContentFormatId) => void
  onTransform: () => void
}

function FormatSelectorComponent({
  formats,
  selectedFormats,
  previews,
  isTransforming,
  onToggleFormat,
  onTransform,
}: FormatSelectorProps) {
  return (
    <section className="sheet p-5 sm:p-6" aria-labelledby="formats-heading">
      <h2 id="formats-heading" className="text-card-title">
        Turn it into
      </h2>
      <p className="mt-1 text-muted-foreground">Up to six. {selectedFormats.length} picked.</p>

      <ul className="mt-4 divide-y divide-border border-y border-border">
        {formats.map((format) => {
          const preview = previews.get(format.format)
          return (
            <li key={format.format}>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3 hover:bg-accent">
                <input
                  type="checkbox"
                  name="format"
                  checked={selectedFormats.includes(format.format)}
                  onChange={() => onToggleFormat(format.format)}
                  className="mt-0.5 size-5 shrink-0 accent-foreground"
                />
                <span className="min-w-0">
                  <span className="font-semibold">{format.name}</span>
                  {preview && (
                    <span className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">
                      {preview.sample_hook}
                    </span>
                  )}
                </span>
              </label>
            </li>
          )
        })}
      </ul>

      <button
        type="button"
        onClick={onTransform}
        disabled={isTransforming || selectedFormats.length === 0}
        className="cta-primary mt-6 h-12 w-full rounded-xs px-4 text-base"
      >
        {isTransforming
          ? 'Remixing…'
          : selectedFormats.length === 0
            ? 'Pick a format to remix'
            : `Remix into ${selectedFormats.length} format${selectedFormats.length !== 1 ? 's' : ''}`}
      </button>
    </section>
  )
}

export const FormatSelector = React.memo(FormatSelectorComponent)
