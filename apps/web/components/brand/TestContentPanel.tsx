'use client'

import React, { memo } from 'react'
import type { VoiceScore } from '@/types/brand'
import ScoreResult from './ScoreResult'

interface TestContentPanelProps {
  testContent: string
  onContentChange: (value: string) => void
  onScore: () => void
  isScoring: boolean
  canScore: boolean
  scoreResult: VoiceScore | null
}

function TestContentPanelComponent({
  testContent,
  onContentChange,
  onScore,
  isScoring,
  canScore,
  scoreResult,
}: TestContentPanelProps): React.ReactElement {
  return (
    <section className="sheet p-5 sm:p-6" aria-labelledby="try-heading">
      <h2 id="try-heading" className="text-card-title">
        Try it
      </h2>
      <label htmlFor="test-content" className="mt-1 block text-muted-foreground">
        Paste anything and see how close it is to the trained voice.
      </label>
      <textarea
        id="test-content"
        name="testContent"
        autoComplete="off"
        value={testContent}
        onChange={(e) => onContentChange(e.target.value)}
        rows={5}
        className="input-field mt-4 w-full rounded-xs px-3 py-2.5 text-base"
      />
      <button
        type="button"
        onClick={onScore}
        disabled={isScoring || !canScore || !testContent.trim()}
        className="cta-secondary mt-4 h-11 w-full rounded-xs px-4"
      >
        {isScoring ? 'Scoring…' : 'Score it'}
      </button>
      {!canScore && (
        <p className="mt-2 text-sm text-muted-foreground">Train the voice first, then score.</p>
      )}
      {scoreResult && (
        <div className="mt-6 border-t border-border pt-6" role="status">
          <ScoreResult score={scoreResult} />
        </div>
      )}
    </section>
  )
}

export const TestContentPanel = memo(TestContentPanelComponent)
export default TestContentPanel
