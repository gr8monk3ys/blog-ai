'use client'

import { useState, useEffect, useCallback } from 'react'
import { API_ENDPOINTS, apiFetch } from '@/lib/api'
import { useLlmConfig } from '@/hooks/useLlmConfig'
import ErrorBoundary from '@/components/ErrorBoundary'
import AppShell from '@/components/AppShell'
import { PageTop } from '@/components/PageTop'
import BrandVoiceSelector from '@/components/brand/BrandVoiceSelector'
import {
  SourceContentForm,
  ContentAnalysisPanel,
  FormatSelector,
  ResultsPanel,
} from '@/components/remix'
import type {
  ContentFormatId,
  ContentFormatInfo,
  RemixRequest,
  RemixResponse,
  RemixPreviewResponse,
  ContentAnalysis,
  RemixedContent,
} from '@/types/remix'
import type { BrandProfile } from '@/types/brand'
import type { LlmProviderType } from '@/types/llm'

function useRemixPageContentView() {
  // State
  const [formats, setFormats] = useState<ContentFormatInfo[]>([])
  const [selectedFormats, setSelectedFormats] = useState<ContentFormatId[]>([])
  const [sourceContent, setSourceContent] = useState<string>('')
  const [sourceTitle, setSourceTitle] = useState<string>('')
  const [analysis, setAnalysis] = useState<ContentAnalysis | null>(null)
  const [previews, setPreviews] = useState<Map<ContentFormatId, RemixPreviewResponse>>(new Map())
  const [results, setResults] = useState<RemixedContent[]>([])
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isTransforming, setIsTransforming] = useState(false)
  const [selectedResult, setSelectedResult] = useState<RemixedContent | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [brandVoiceEnabled, setBrandVoiceEnabled] = useState(false)
  const [selectedBrandProfile, setSelectedBrandProfile] = useState<BrandProfile | null>(null)

  const {
    config: llmConfig,
    availableProviders,
    defaultProvider,
    error: llmConfigError,
  } = useLlmConfig()
  const [provider, setProvider] = useState<LlmProviderType>(defaultProvider)
  const [providerTouched, setProviderTouched] = useState(false)

  useEffect(() => {
    if (!providerTouched) setProvider(defaultProvider)
  }, [defaultProvider, providerTouched])

  useEffect(() => {
    if (!availableProviders.includes(provider)) setProvider(defaultProvider)
  }, [availableProviders, defaultProvider, provider])

  // Fetch available formats on mount
  useEffect(() => {
    const fetchFormats = async () => {
      try {
        const data = await apiFetch<ContentFormatInfo[]>(API_ENDPOINTS.remix.formats)
        setFormats(data)
      } catch (err) {
        console.error('Failed to fetch formats:', err)
        setError('Failed to load formats')
      }
    }
    fetchFormats()
  }, [])

  // Analyze content
  const analyzeContent = useCallback(async () => {
    if (!sourceContent.trim()) {
      setError('Please enter some content to analyze')
      return
    }

    setIsAnalyzing(true)
    setError(null)

    try {
      const response = await apiFetch<{ success: boolean; analysis: ContentAnalysis }>(
        API_ENDPOINTS.remix.analyze,
        {
          method: 'POST',
          body: JSON.stringify({
            source_content: {
              title: sourceTitle || 'Untitled',
              body: sourceContent,
            },
            provider,
          }),
        }
      )

      if (response.success) {
        setAnalysis(response.analysis)
        // Auto-select suggested formats
        setSelectedFormats(response.analysis.suggested_formats.slice(0, 3))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed')
    } finally {
      setIsAnalyzing(false)
    }
  }, [sourceContent, sourceTitle, provider])

  // Preview a format
  const previewFormat = useCallback(async (formatId: ContentFormatId) => {
    try {
      const response = await apiFetch<RemixPreviewResponse>(
        API_ENDPOINTS.remix.preview,
        {
          method: 'POST',
          body: JSON.stringify({
            source_content: {
              title: sourceTitle || 'Untitled',
              body: sourceContent,
            },
            target_format: formatId,
            provider,
          }),
        }
      )
      setPreviews(prev => new Map(prev).set(formatId, response))
    } catch (err) {
      console.error(`Preview failed for ${formatId}:`, err)
    }
  }, [sourceContent, sourceTitle, provider])

  // Toggle format selection
  const toggleFormat = useCallback((formatId: ContentFormatId) => {
    setSelectedFormats(prev => {
      if (prev.includes(formatId)) {
        return prev.filter(f => f !== formatId)
      }
      if (prev.length >= 6) {
        setError('Maximum 6 formats per remix')
        return prev
      }
      // Preview when selecting
      if (!previews.has(formatId)) {
        previewFormat(formatId)
      }
      return [...prev, formatId]
    })
  }, [previews, previewFormat])

  // Transform content
  const transformContent = useCallback(async () => {
    if (selectedFormats.length === 0) {
      setError('Please select at least one target format')
      return
    }

    if (brandVoiceEnabled && !selectedBrandProfile) {
      setError('Select a brand profile (or disable Brand Voice) to continue.')
      return
    }

    setIsTransforming(true)
    setError(null)

    try {
      const request: RemixRequest = {
        source_content: {
          title: sourceTitle || 'Untitled',
          body: sourceContent,
        },
        target_formats: selectedFormats,
        preserve_voice: true,
        conversation_id: crypto.randomUUID(),
        provider,
        ...(brandVoiceEnabled && selectedBrandProfile?.id
          ? { brand_profile_id: selectedBrandProfile.id }
          : {}),
      }

      const response = await apiFetch<RemixResponse>(
        API_ENDPOINTS.remix.transform,
        {
          method: 'POST',
          body: JSON.stringify(request),
        }
      )

      if (response.success) {
        setResults(response.remixed_content)
        setAnalysis(response.source_analysis)
        const firstResult = response.remixed_content[0]
        if (firstResult) {
          setSelectedResult(firstResult)
        }
      } else {
        setError(response.message || 'Transformation failed')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transformation failed')
    } finally {
      setIsTransforming(false)
    }
  }, [selectedFormats, sourceTitle, sourceContent, provider, brandVoiceEnabled, selectedBrandProfile])

  return (
    <AppShell
      board
      top={
        <PageTop
          plain
          title="Remix a post"
          lead="Paste something you’ve written and turn it into a thread, a LinkedIn post, a newsletter and more."
        />
      }
    >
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

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 lg:gap-8">
        <div className="space-y-6">
          <SourceContentForm
            sourceTitle={sourceTitle}
            sourceContent={sourceContent}
            isAnalyzing={isAnalyzing}
            onTitleChange={setSourceTitle}
            onContentChange={setSourceContent}
            onAnalyze={analyzeContent}
          >
            <BrandVoiceSelector
              enabled={brandVoiceEnabled}
              onEnabledChange={setBrandVoiceEnabled}
              selectedProfile={selectedBrandProfile}
              onProfileChange={setSelectedBrandProfile}
            />
            <div className="border-t border-border pt-5">
              <label htmlFor="remix-provider" className="mb-1 block font-semibold">
                Written by
              </label>
              <select
                name="remix-provider"
                id="remix-provider"
                value={provider}
                onChange={(e) => {
                  setProviderTouched(true)
                  setProvider(e.target.value as LlmProviderType)
                }}
                className="input-field h-11 w-full rounded-xs px-3 text-base"
              >
                {availableProviders.map((p) => {
                  const model = llmConfig?.models?.[p]
                  const name = p === 'openai' ? 'OpenAI' : p === 'anthropic' ? 'Anthropic' : 'Gemini'
                  return (
                    <option key={p} value={p}>
                      {name}
                      {model ? ` (${model})` : ''}
                    </option>
                  )
                })}
              </select>
              {llmConfigError && (
                <p className="mt-2 text-sm" role="alert">
                  {llmConfigError}. Showing default providers.
                </p>
              )}
            </div>
          </SourceContentForm>

          {analysis && <ContentAnalysisPanel analysis={analysis} />}

          <FormatSelector
            formats={formats}
            selectedFormats={selectedFormats}
            previews={previews}
            isTransforming={isTransforming}
            onToggleFormat={toggleFormat}
            onTransform={transformContent}
          />
        </div>

        <ResultsPanel
          results={results}
          formats={formats}
          selectedResult={selectedResult}
          onSelectResult={setSelectedResult}
        />
      </div>
    </AppShell>
  )
}

export default function RemixPageClient() {
  return (
    <ErrorBoundary>
      {useRemixPageContentView()}
    </ErrorBoundary>
  )
}
