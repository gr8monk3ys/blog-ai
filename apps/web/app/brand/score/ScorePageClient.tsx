'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { API_ENDPOINTS, apiFetch } from '@/lib/api'
import { fetchBrandProfiles, PROFILES_UNAVAILABLE } from '@/lib/brand-profiles'
import ErrorBoundary from '@/components/ErrorBoundary'
import ScoreResult from '@/components/brand/ScoreResult'
import AppShell from '@/components/AppShell'
import { PageTop } from '@/components/PageTop'
import { Working } from '@/components/ui/Working'
import type { BrandProfile, VoiceScore, ContentType } from '@/types/brand'

const CONTENT_TYPES: { value: ContentType; label: string }[] = [
  { value: 'text', label: 'General text' },
  { value: 'blog', label: 'Blog post' },
  { value: 'email', label: 'Email' },
  { value: 'social', label: 'Social media' },
  { value: 'website', label: 'Website copy' },
  { value: 'article', label: 'Article' },
]

interface ScoreResponse {
  success: boolean
  score: VoiceScore
  grade: string
  passed: boolean
}

interface VoicePickerProps {
  profiles: BrandProfile[]
  selected: BrandProfile | null
  loading: boolean
  /** The voices could not be fetched, so an empty list says nothing about the account. */
  failed: boolean
  onSelect: (id: string) => void
}

function VoicePicker({ profiles, selected, loading, failed, onSelect }: VoicePickerProps) {
  return (
    <div>
      <label htmlFor="profile-select" className="mb-1 block font-semibold">
        Brand voice
      </label>
      <select
        name="profile-select"
        id="profile-select"
        value={selected?.id ?? ''}
        disabled={loading || profiles.length === 0}
        onChange={(e) => onSelect(e.target.value)}
        className="input-field h-11 w-full rounded-xs px-3 text-base"
      >
        <option value="">{loading ? 'Loading…' : 'Choose a voice'}</option>
        {profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.isDefault ? ' (default)' : ''}
          </option>
        ))}
      </select>
      {!loading && profiles.length === 0 && !failed && (
        <p className="mt-2">
          No brand voices yet.{' '}
          <Link href="/brand" className="font-semibold underline underline-offset-2">
            Create one
          </Link>{' '}
          first.
        </p>
      )}
      {selected && (
        <p className="mt-1 text-sm text-muted-foreground">
          Sounds {selected.toneKeywords.slice(0, 3).join(', ')}
        </p>
      )}
    </div>
  )
}

function useScorePage() {
  const [profiles, setProfiles] = useState<BrandProfile[]>([])
  const [loadingProfiles, setLoadingProfiles] = useState(true)
  const [selectedProfileId, setSelectedProfileId] = useState<string>('')
  const [content, setContent] = useState<string>('')
  const [contentType, setContentType] = useState<ContentType>('text')
  const [isScoring, setIsScoring] = useState(false)
  const [scoreResponse, setScoreResponse] = useState<ScoreResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Load profiles on mount
  useEffect(() => {
    let mounted = true

    const load = async () => {
      setLoadingProfiles(true)
      let loaded: BrandProfile[] = []
      try {
        loaded = await fetchBrandProfiles({ activeOnly: true })
      } catch {
        if (mounted) setError(PROFILES_UNAVAILABLE)
      }
      if (!mounted) return
      setProfiles(loaded)
      const defaultProfile = loaded.find((p) => p.isDefault) ?? loaded[0]
      if (defaultProfile?.id) {
        setSelectedProfileId(defaultProfile.id)
      }
      setLoadingProfiles(false)
    }

    load()
    return () => {
      mounted = false
    }
  }, [])

  const handleScore = useCallback(async () => {
    if (!selectedProfileId || !content.trim()) return

    setIsScoring(true)
    setError(null)
    setScoreResponse(null)

    try {
      const response = await apiFetch<ScoreResponse>(API_ENDPOINTS.brandVoice.score, {
        method: 'POST',
        body: JSON.stringify({
          profile_id: selectedProfileId,
          content: content.trim(),
          content_type: contentType,
        }),
      })

      if (response.success) {
        setScoreResponse(response)
      } else {
        setError('Scoring did not return a result. Ensure this profile has been trained.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scoring failed. Please try again.')
    } finally {
      setIsScoring(false)
    }
  }, [selectedProfileId, content, contentType])

  const selectedProfile = profiles.find((p) => p.id === selectedProfileId) ?? null
  const canScore = !!selectedProfileId && content.trim().length > 0 && !isScoring

  const wordCount = content.trim().split(/\s+/).filter(Boolean).length

  return (
    <AppShell
      board
      top={
        <PageTop
          plain
          back={{ href: '/brand', label: 'All brand voices' }}
          title="Score a draft"
          lead="Paste any copy and see how closely it matches a voice you’ve trained, and what to change."
        />
      }
    >
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-8">
        <section className="sheet p-5 sm:p-6" aria-label="Draft to score">
          <label htmlFor="content-textarea" className="mb-1 block font-semibold">
            Your draft
          </label>
          <textarea
            name="content-textarea"
            autoComplete="off"
            id="content-textarea"
            value={content}
            onChange={(e) => {
              setContent(e.target.value)
              setScoreResponse(null)
            }}
            placeholder="Paste the draft here…"
            rows={12}
            className="input-field w-full rounded-xs px-3 py-2.5 text-base"
          />
          <p className="mt-1 text-sm text-muted-foreground tabular-nums">{wordCount} words</p>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <VoicePicker
              profiles={profiles}
              selected={selectedProfile}
              loading={loadingProfiles}
              failed={error !== null}
              onSelect={(id) => {
                setSelectedProfileId(id)
                setScoreResponse(null)
              }}
            />
            <div>
              <label htmlFor="content-type-select" className="mb-1 block font-semibold">
                Kind of writing
              </label>
              <select
                name="content-type-select"
                id="content-type-select"
                value={contentType}
                onChange={(e) => setContentType(e.target.value as ContentType)}
                className="input-field h-11 w-full rounded-xs px-3 text-base"
              >
                {CONTENT_TYPES.map((ct) => (
                  <option key={ct.value} value={ct.value}>
                    {ct.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleScore}
            disabled={!canScore}
            className="cta-primary mt-6 h-12 rounded-xs px-7 text-base"
          >
            {isScoring ? 'Scoring…' : 'Score draft'}
          </button>
        </section>

        <div aria-live="polite">
          {error ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-4 border-l-4 border-destructive bg-card p-4 text-destructive"
            >
              <p>{error}</p>
              <button type="button" onClick={() => setError(null)} className="label-link text-sm">
                Dismiss
              </button>
            </div>
          ) : isScoring ? (
            <Working label="Reading your draft" />
          ) : scoreResponse ? (
            <section className="sheet p-5 sm:p-6" aria-label="Score">
              <p
                className={`mb-4 font-semibold ${
                  scoreResponse.passed ? 'text-success' : 'text-destructive'
                }`}
              >
                Grade {scoreResponse.grade}, {scoreResponse.passed ? 'on voice' : 'off voice'}
              </p>
              <ScoreResult score={scoreResponse.score} />
            </section>
          ) : (
            <div>
              <h2 className="text-card-title">The score goes here</h2>
              <p className="mt-2">
                It covers tone, vocabulary and style, with notes on what to change. A voice has to be
                trained before it can score anything.
              </p>
              <Link href="/brand/train" className="label-link mt-3">
                Train a voice
              </Link>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  )
}

export default function ScorePageClient() {
  return (
    <ErrorBoundary>
      {useScorePage()}
    </ErrorBoundary>
  )
}
