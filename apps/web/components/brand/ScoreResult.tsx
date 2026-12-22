'use client'

import React, { memo } from 'react'
import type { VoiceScore } from '@/types/brand'
import { Meter } from '../ui/Meter'

interface ScoreResultProps {
  score: VoiceScore
}

const percent = (value: number): number => Math.round(value * 100)

function ScoreResultComponent({ score }: ScoreResultProps): React.ReactElement {
  const parts = [
    { label: 'Tone', value: percent(score.tone_match) },
    { label: 'Vocabulary', value: percent(score.vocabulary_match) },
    { label: 'Style', value: percent(score.style_match) },
  ]

  return (
    <div>
      <p className="flex items-baseline gap-2">
        <span className="text-5xl font-extrabold tracking-tight tabular-nums">
          {percent(score.overall_score)}%
        </span>
        <span className="text-muted-foreground">voice match</span>
      </p>

      <dl className="mt-5 space-y-3">
        {parts.map((part) => (
          <div key={part.label} className="grid grid-cols-[6rem_1fr_3rem] items-center gap-3">
            <dt>{part.label}</dt>
            <dd>
              <Meter value={part.value} />
            </dd>
            <dd className="text-right font-semibold tabular-nums">{part.value}%</dd>
          </div>
        ))}
      </dl>

      {score.suggestions.length > 0 && (
        <div className="mt-6 border-t border-border pt-5">
          <h3 className="font-bold">What to change</h3>
          <ol className="mt-3 space-y-3 text-mark">
            {score.suggestions.map((suggestion, i) => (
              <li key={i} className="grid grid-cols-[1.25rem_1fr] gap-1 font-medium leading-snug">
                <span aria-hidden="true" className="text-sm leading-snug font-semibold">
                  {i + 1}
                </span>
                {suggestion}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}

export const ScoreResult = memo(ScoreResultComponent)
export default ScoreResult
