'use client'

import React from 'react'
import type { ContentAnalysis } from '@/types/remix'

interface ContentAnalysisPanelProps {
  analysis: ContentAnalysis
}

function ContentAnalysisPanelComponent({ analysis }: ContentAnalysisPanelProps) {
  return (
    <section className="sheet p-5 sm:p-6" aria-labelledby="analysis-heading">
      <h2 id="analysis-heading" className="text-card-title">
        What this post says
      </h2>
      <p className="mt-2">{analysis.summary}</p>
      <ul className="mt-4 list-disc space-y-1.5 pl-5">
        {analysis.key_points.map((point: string, i: number) => (
          <li key={i}>{point}</li>
        ))}
      </ul>
      <dl className="mt-5 space-y-2 border-t border-border pt-4 text-sm">
        {[
          ['Tone', analysis.tone],
          ['Audience', analysis.target_audience],
          ['Keywords', analysis.keywords.join(', ')],
        ].map(([label, value]) => (
          <div key={label} className="grid grid-cols-[6rem_1fr] gap-3">
            <dt className="font-semibold">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export const ContentAnalysisPanel = React.memo(ContentAnalysisPanelComponent)
