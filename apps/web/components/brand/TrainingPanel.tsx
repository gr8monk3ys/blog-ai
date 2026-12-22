'use client'

import React, { memo } from 'react'
import type { VoiceFingerprint, TrainingStatus } from '@/types/brand'

interface TrainingPanelProps {
  trainingStatus: TrainingStatus
  sampleCount: number
  fingerprint: VoiceFingerprint | null
  isTraining: boolean
  onTrain: () => void
}

const STATUS: Partial<Record<TrainingStatus, string>> = {
  untrained: 'Not trained yet.',
  training: 'Reading your samples…',
  trained: 'Trained and ready to use.',
  failed: 'The last training run failed. Try again.',
}

function TrainingPanelComponent({
  trainingStatus,
  sampleCount,
  fingerprint,
  isTraining,
  onTrain,
}: TrainingPanelProps): React.ReactElement {
  return (
    <section className="sheet p-5 sm:p-6" aria-labelledby="training-heading">
      <h2 id="training-heading" className="text-card-title">
        Train the voice
      </h2>
      <p role="status" className="mt-1 text-muted-foreground">
        {STATUS[trainingStatus] ?? trainingStatus}{' '}
        {sampleCount === 0
          ? 'Add at least one sample first.'
          : `${sampleCount} sample${sampleCount !== 1 ? 's' : ''} to learn from.`}
      </p>
      <button
        type="button"
        onClick={onTrain}
        disabled={isTraining || sampleCount === 0}
        className="cta-primary mt-5 h-12 w-full rounded-xs px-4 text-base"
      >
        {isTraining ? 'Training…' : fingerprint ? 'Train again' : 'Train voice'}
      </button>

      {fingerprint && (
        <div className="mt-6 border-t border-border pt-5">
          <h3 className="font-bold">What it heard</h3>
          <p className="mt-2 text-lg leading-snug">{fingerprint.voice_summary}</p>
          <p className="mt-3 text-sm text-muted-foreground">
            Training quality {Math.round(fingerprint.training_quality * 100)}%, from{' '}
            {fingerprint.sample_count} sample{fingerprint.sample_count !== 1 ? 's' : ''}.
          </p>
        </div>
      )}
    </section>
  )
}

export const TrainingPanel = memo(TrainingPanelComponent)
export default TrainingPanel
