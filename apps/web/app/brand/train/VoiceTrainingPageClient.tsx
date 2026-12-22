'use client'

import { useState, useCallback } from 'react'
import { API_ENDPOINTS, apiFetch } from '@/lib/api'
import { useConfirmModal } from '@/hooks/useConfirmModal'
import AppShell from '@/components/AppShell'
import { PageTop } from '@/components/PageTop'
import ErrorBoundary from '@/components/ErrorBoundary'
import {
  ProfileSelector,
  SampleForm,
  SamplesList,
  TrainingPanel,
  TestContentPanel,
} from '@/components/brand'
import type {
  VoiceFingerprint,
  VoiceScore,
  TrainingStatus,
} from '@/types/brand'

interface SampleListItem {
  id: string
  title?: string
  word_count: number
  content_type: string
  is_analyzed: boolean
  quality_score: number
  is_primary_example: boolean
}

function useVoiceTrainingPageContentView() {
  // Confirm modal hook
  const { confirm, ConfirmModalComponent } = useConfirmModal()

  // State
  const [profileId, setProfileId] = useState<string>('')
  const [samples, setSamples] = useState<SampleListItem[]>([])
  const [fingerprint, setFingerprint] = useState<VoiceFingerprint | null>(null)
  const [trainingStatus, setTrainingStatus] = useState<TrainingStatus>('untrained')
  const [isLoading, setIsLoading] = useState(false)
  const [isTraining, setIsTraining] = useState(false)
  const [isScoring, setIsScoring] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Form state
  const [newSampleContent, setNewSampleContent] = useState('')
  const [newSampleTitle, setNewSampleTitle] = useState('')
  const [newSampleType, setNewSampleType] = useState<string>('text')

  // Test content state
  const [testContent, setTestContent] = useState('')
  const [scoreResult, setScoreResult] = useState<VoiceScore | null>(null)

  // Load samples for a profile
  const loadSamples = useCallback(async (id: string) => {
    if (!id) return
    setIsLoading(true)
    setError(null)

    try {
      const response = await apiFetch<{
        profile_id: string
        sample_count: number
        samples: SampleListItem[]
      }>(API_ENDPOINTS.brandVoice.samplesByProfile(id))
      setSamples(response.samples)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load samples')
    } finally {
      setIsLoading(false)
    }
  }, [])

  // Load training status
  const loadStatus = useCallback(async (id: string) => {
    if (!id) return
    try {
      const response = await apiFetch<{
        status: TrainingStatus
        has_fingerprint: boolean
        voice_summary?: string
      }>(API_ENDPOINTS.brandVoice.status(id))
      setTrainingStatus(response.status)

      if (response.has_fingerprint) {
        const fpResponse = await apiFetch<{ fingerprint: VoiceFingerprint }>(
          API_ENDPOINTS.brandVoice.fingerprint(id)
        )
        setFingerprint(fpResponse.fingerprint)
      }
    } catch (err) {
      console.error('Failed to load status:', err)
    }
  }, [])

  // Handle profile ID change
  const handleProfileLoad = useCallback((id: string) => {
    const next = (id || '').trim()
    if (!next) return
    setProfileId(next)
    setSamples([])
    setFingerprint(null)
    setTrainingStatus('untrained')
    setScoreResult(null)
    loadSamples(next)
    loadStatus(next)
  }, [loadSamples, loadStatus])

  // Add a new sample
  const addSample = useCallback(async () => {
    if (!profileId || !newSampleContent.trim()) {
      setError('Please enter content for the sample')
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      await apiFetch(API_ENDPOINTS.brandVoice.samples, {
        method: 'POST',
        body: JSON.stringify({
          profile_id: profileId,
          content: newSampleContent,
          content_type: newSampleType,
          title: newSampleTitle || undefined,
        }),
      })

      setNewSampleContent('')
      setNewSampleTitle('')
      await loadSamples(profileId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add sample')
    } finally {
      setIsLoading(false)
    }
  }, [profileId, newSampleContent, newSampleType, newSampleTitle, loadSamples])

  // Delete a sample
  const deleteSample = useCallback(async (sampleId: string) => {
    const confirmed = await confirm({
      title: 'Delete Sample',
      message: 'Are you sure you want to delete this sample? This action cannot be undone.',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      variant: 'danger',
    })

    if (!confirmed) return

    try {
      await apiFetch(API_ENDPOINTS.brandVoice.deleteSample(profileId, sampleId), {
        method: 'DELETE',
      })
      await loadSamples(profileId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete sample')
    }
  }, [confirm, profileId, loadSamples])

  // Train the voice
  const trainVoice = useCallback(async () => {
    if (!profileId || samples.length === 0) {
      setError('Add at least one sample before training')
      return
    }

    setIsTraining(true)
    setTrainingStatus('training')
    setError(null)

    try {
      const response = await apiFetch<{
        success: boolean
        fingerprint: VoiceFingerprint
        training_quality: number
        voice_summary: string
      }>(API_ENDPOINTS.brandVoice.train, {
        method: 'POST',
        body: JSON.stringify({ profile_id: profileId }),
      })

      if (response.success) {
        setFingerprint(response.fingerprint)
        setTrainingStatus('trained')
      }
    } catch (err) {
      setTrainingStatus('failed')
      setError(err instanceof Error ? err.message : 'Training failed')
    } finally {
      setIsTraining(false)
    }
  }, [profileId, samples.length])

  // Score test content
  const scoreContent = useCallback(async () => {
    if (!profileId || !testContent.trim() || !fingerprint) {
      setError('Enter content to test and ensure voice is trained')
      return
    }

    setIsScoring(true)
    setError(null)

    try {
      const response = await apiFetch<{
        success: boolean
        score: VoiceScore
        grade: string
        passed: boolean
      }>(API_ENDPOINTS.brandVoice.score, {
        method: 'POST',
        body: JSON.stringify({
          profile_id: profileId,
          content: testContent,
          content_type: 'text',
        }),
      })

      if (response.success) {
        setScoreResult(response.score)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scoring failed')
    } finally {
      setIsScoring(false)
    }
  }, [profileId, testContent, fingerprint])

  return (
    <AppShell
      board
      top={
        <PageTop
          plain
          back={{ href: '/brand', label: 'All brand voices' }}
          title="Train a voice"
          lead="Paste writing you’re proud of. Blog AI learns its tone, vocabulary and style, and scores new drafts against it."
        >
          <div className="mt-6">
            <ProfileSelector
              profileId={profileId}
              onProfileIdChange={setProfileId}
              onLoad={handleProfileLoad}
            />
          </div>
        </PageTop>
      }
    >
      <ConfirmModalComponent />

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start justify-between gap-4 border-l-4 border-destructive bg-card p-4 text-destructive"
        >
          <p>{error}</p>
          <button type="button" onClick={() => setError(null)} className="label-link text-sm">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-8">
        <div className="space-y-6">
          <SampleForm
            title={newSampleTitle}
            content={newSampleContent}
            contentType={newSampleType}
            isLoading={isLoading}
            onTitleChange={setNewSampleTitle}
            onContentChange={setNewSampleContent}
            onContentTypeChange={setNewSampleType}
            onSubmit={addSample}
          />
          <SamplesList samples={samples} onDelete={deleteSample} />
        </div>

        <div className="space-y-6">
          <TrainingPanel
            trainingStatus={trainingStatus}
            sampleCount={samples.length}
            fingerprint={fingerprint}
            isTraining={isTraining}
            onTrain={trainVoice}
          />
          <TestContentPanel
            testContent={testContent}
            onContentChange={setTestContent}
            onScore={scoreContent}
            isScoring={isScoring}
            canScore={!!fingerprint}
            scoreResult={scoreResult}
          />
        </div>
      </div>
    </AppShell>
  )
}

export default function VoiceTrainingPageClient() {
  return (
    <ErrorBoundary>
      {useVoiceTrainingPageContentView()}
    </ErrorBoundary>
  )
}
