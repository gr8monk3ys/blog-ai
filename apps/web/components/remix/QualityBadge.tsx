'use client'

import React from 'react'
import type { QualityScore } from '@/types/remix'

interface QualityBadgeProps {
  score: QualityScore
}

function QualityBadgeComponent({ score }: QualityBadgeProps) {
  const grade =
    score.overall >= 0.9
      ? 'A+'
      : score.overall >= 0.8
        ? 'A'
        : score.overall >= 0.7
          ? 'B'
          : score.overall >= 0.6
            ? 'C'
            : 'D'

  return (
    <span className="text-sm tabular-nums">
      {grade} ({Math.round(score.overall * 100)}%)
    </span>
  )
}

export const QualityBadge = React.memo(QualityBadgeComponent)
