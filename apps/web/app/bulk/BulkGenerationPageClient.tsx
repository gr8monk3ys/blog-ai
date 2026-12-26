'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import Link from 'next/link'
import { v4 as uuidv4 } from 'uuid'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { TrashIcon } from '@heroicons/react/24/outline'
import {
  BulkGenerationItem,
  BulkJobStartResponse,
  ProviderStrategy,
  CostEstimate,
  ExportFormat,
  EnhancedBatchStatus,
  EnhancedBatchItemResult,
} from '../../types/bulk'
import UsageIndicator, { useUsageCheck } from '../../components/UsageIndicator'
import { API_ENDPOINTS, getDefaultHeaders } from '../../lib/api'
import { unavailablePasses } from '../../components/PassToggle'
import { useLlmConfig } from '../../hooks/useLlmConfig'
import type { LlmProviderType } from '../../types/llm'
import {
  TONE_OPTIONS,
  PROVIDER_META,
  STRATEGY_OPTIONS,
  EXPORT_OPTIONS,
} from './constants'
import { createDraftItem, parseCSV, type BulkDraftItem } from './csv'
import { formatCurrency, formatNumber } from '@/lib/format'
import { Meter } from '../../components/ui/Meter'

function useBulkGenerationPageView() {
  const [conversationId] = useState(() => uuidv4())
  const [items, setItems] = useState<BulkDraftItem[]>([])
  const [sharedTone, setSharedTone] = useState('informative')
  const [wantsResearch, setWantsResearch] = useState(false)
  const [proofread, setProofread] = useState(true)
  const [humanize, setHumanize] = useState(true)
  const [parallelLimit, setParallelLimit] = useState(3)

  // Tier 1 features: Provider and cost tracking
  const [providerStrategy, setProviderStrategy] = useState<ProviderStrategy>('single')
  const { config: llmConfig, availableProviders, defaultProvider, features } = useLlmConfig()
  const noResearch = unavailablePasses(features).research
  const useResearch = wantsResearch && !noResearch
  const [preferredProvider, setPreferredProvider] = useState<LlmProviderType>(defaultProvider)
  const [providerTouched, setProviderTouched] = useState(false)
  const [costEstimate, setCostEstimate] = useState<CostEstimate | null>(null)
  const [providersUsed, setProvidersUsed] = useState<Record<string, number>>({})
  const [actualCost, setActualCost] = useState(0)
  const [showExportMenu, setShowExportMenu] = useState(false)

  const [jobId, setJobId] = useState<string | null>(null)
  const [status, setStatus] = useState<EnhancedBatchStatus | null>(null)
  const [results, setResults] = useState<EnhancedBatchItemResult[]>([])
  const [isProcessing, setIsProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activationHint, setActivationHint] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null)

  const { canGenerate, checkUsage } = useUsageCheck()

  useEffect(() => {
    if (!providerTouched) setPreferredProvider(defaultProvider)
  }, [defaultProvider, providerTouched])

  useEffect(() => {
    if (!availableProviders.includes(preferredProvider)) setPreferredProvider(defaultProvider)
  }, [availableProviders, defaultProvider, preferredProvider])

  useEffect(() => {
    if (typeof window === 'undefined' || items.length > 0) return

    const params = new URLSearchParams(window.location.search)
    if (params.get('source') !== 'onboarding') return

    const topic = params.get('topic')?.trim() || ''
    const tone = params.get('tone')?.trim() || sharedTone
    const contentType = params.get('contentType')?.trim()

    if (topic) {
      setItems([createDraftItem(topic, [], tone)])
    }

    if (tone) {
      setSharedTone(tone)
    }

    if (contentType === 'marketing-copy') {
      setWantsResearch(true)
      setHumanize(true)
    }

    setActivationHint(
      'Your first batch was prefilled from onboarding. Add a few more topics or run this one now to complete the activation loop.'
    )
  }, [items.length, sharedTone])

  // Add a single item manually
  const addItem = () => {
    setItems((prev) => [...prev, createDraftItem('', [], sharedTone)])
  }

  // Remove an item
  const removeItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index))
  }

  // Update an item
  const updateItem = (index: number, field: keyof BulkGenerationItem, value: string | string[]) => {
    const newItems = [...items]
    const currentItem = newItems[index]
    if (!currentItem) return

    if (field === 'keywords' && typeof value === 'string') {
      newItems[index] = {
        ...currentItem,
        keywords: value.split(',').flatMap((k) => k.trim() || []),
      }
    } else if (field === 'topic' && typeof value === 'string') {
      newItems[index] = { ...currentItem, topic: value }
    } else if (field === 'tone' && typeof value === 'string') {
      newItems[index] = { ...currentItem, tone: value }
    }
    setItems(newItems)
  }

  // Estimate cost when items change
  const estimateCost = useCallback(async () => {
    if (items.length === 0) {
      setCostEstimate(null)
      return
    }

    try {
      const response = await fetch(
	        `${API_ENDPOINTS.batch.estimate}?provider_strategy=${providerStrategy}&preferred_provider=${preferredProvider}&research_enabled=${useResearch}`,
	        {
	          method: 'POST',
	          headers: await getDefaultHeaders(),
	          body: JSON.stringify(items.map(item => ({
	            topic: item.topic,
	            keywords: item.keywords,
	            tone: item.tone || sharedTone,
            content_type: 'blog',
          }))),
        }
      )

      if (response.ok) {
        const estimate = (await response.json()) as CostEstimate
        setCostEstimate(estimate)
      }
    } catch (err) {
      console.error('Failed to estimate cost:', err)
    }
  }, [items, providerStrategy, preferredProvider, useResearch, sharedTone])

  // Re-estimate cost when inputs change (debounced)
  useEffect(() => {
    if (isProcessing) return
    const timeout = setTimeout(() => {
      void estimateCost()
    }, 400)
    return () => clearTimeout(timeout)
  }, [estimateCost, isProcessing])

  // Retry failed items
  const retryFailed = async () => {
    if (!jobId || !status?.can_retry_failed) return

    const failedIndices = results
      .filter(r => !r.success)
      .map(r => r.index)

    if (failedIndices.length === 0) {
      setError('No failed items to retry')
      return
    }

	    try {
	      const response = await fetch(API_ENDPOINTS.batch.retry(jobId), {
	        method: 'POST',
	        headers: await getDefaultHeaders(),
	        body: JSON.stringify({
	          item_indices: failedIndices,
	          change_provider: preferredProvider,
	        }),
      })

      if (!response.ok) {
        throw new Error('Failed to start retry')
      }

      const data = (await response.json()) as { retry_job_id: string }
      setJobId(data.retry_job_id)
      setStatus(null)
      setResults([])
      setProvidersUsed({})
      setActualCost(0)
      setIsProcessing(true)
      startPolling(data.retry_job_id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retry failed items')
    }
  }

  // Export results in different formats
  const exportResults = async (format: ExportFormat) => {
    if (!jobId) return

	    try {
	      const response = await fetch(API_ENDPOINTS.batch.export(jobId, format), {
	        headers: await getDefaultHeaders(),
	      })

      if (!response.ok) {
        throw new Error('Failed to export results')
      }

      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `batch-${jobId.slice(0, 8)}.${format === 'markdown' ? 'md' : format}`
      a.click()
      URL.revokeObjectURL(url)
      setShowExportMenu(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export results')
    }
  }

  // Handle CSV file upload
  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (e) => {
      const text = e.target?.result as string
      const { rows, errors } = parseCSV(text)

      if (errors.length > 0) {
        setError(`CSV parsing errors:\n${errors.join('\n')}`)
      } else {
        setError(null)
      }

      if (rows.length > 0) {
        const newItems: BulkDraftItem[] = rows.map((row) =>
          createDraftItem(
            row.topic,
            row.keywords
              ? row.keywords.split(',').flatMap((k) => k.trim() || [])
              : [],
            row.tone || sharedTone
          )
        )
        setItems((prev) => [...prev, ...newItems])
      }
    }
    reader.readAsText(file)

    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  // Start bulk generation
  const startGeneration = async () => {
    if (items.length === 0) {
      setError('Add at least one item to generate')
      return
    }

    // Check usage before starting
    const hasUsage = await checkUsage()
    if (!hasUsage) {
      setError('You have reached your usage limit. Upgrade to continue.')
      return
    }

    setIsProcessing(true)
    setError(null)
    setResults([])

	    try {
	      const fallbackProviders = availableProviders.filter((p) => p !== preferredProvider)

	      const response = await fetch(API_ENDPOINTS.batch.create, {
	        method: 'POST',
	        headers: await getDefaultHeaders(),
	        body: JSON.stringify({
	          items: items.map((item) => ({
	            topic: item.topic,
	            keywords: item.keywords,
	            tone: item.tone || sharedTone,
	            content_type: 'blog',
	          })),
	          provider_strategy: providerStrategy,
	          preferred_provider: preferredProvider,
	          fallback_providers: fallbackProviders,
	          parallel_limit: parallelLimit,
	          research_enabled: useResearch,
	          proofread_enabled: proofread,
	          humanize_enabled: humanize,
	          conversation_id: conversationId,
	          name: `Bulk Generation (${items.length})`,
	        }),
	      })

	      if (!response.ok) {
	        const errorData = (await response.json()) as { detail?: string | { error?: string } }
	        const detail = errorData.detail
	        throw new Error(
	          (typeof detail === 'string' ? detail : detail?.error) || 'Failed to start batch generation'
	        )
	      }

	      const data = (await response.json()) as BulkJobStartResponse
	      setJobId(data.job_id)
	      setStatus(null)
	      setProvidersUsed({})
	      setActualCost(0)

	      // Start polling for status
	      startPolling(data.job_id)
	    } catch (err) {
	      setError(err instanceof Error ? err.message : 'Failed to start batch generation')
	      setIsProcessing(false)
	    }
	  }

  // Poll for job status
  const startPolling = (id: string) => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current)
    }

	    const poll = async () => {
	      try {
	        const response = await fetch(API_ENDPOINTS.batch.status(id), {
	          headers: await getDefaultHeaders(),
	        })

        if (!response.ok) {
          throw new Error('Failed to fetch status')
        }

	        const statusData = (await response.json()) as EnhancedBatchStatus
	        setStatus(statusData)
	        setProvidersUsed(statusData.providers_used || {})
	        setActualCost(statusData.actual_cost_usd || 0)

	        if (['completed', 'failed', 'cancelled', 'partial'].includes(statusData.status)) {
	          // Job finished, fetch results
	          stopPolling()
	          fetchResults(id)
	        }
	      } catch (err) {
	        console.error('Error polling status:', err)
      }
    }

    poll() // Initial poll
    pollIntervalRef.current = setInterval(poll, 2000)
  }

  const stopPolling = () => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current)
      pollIntervalRef.current = null
    }
  }

  // Fetch final results
	  const fetchResults = async (id: string) => {
	    try {
	      const response = await fetch(API_ENDPOINTS.batch.results(id), {
	        headers: await getDefaultHeaders(),
	      })

      if (!response.ok) {
        throw new Error('Failed to fetch results')
      }

	      const data = (await response.json()) as {
	        results?: EnhancedBatchItemResult[]
	        providers_used?: Record<string, number>
	        total_cost_usd?: number
	      }
	      setResults(data.results || [])
	      setProvidersUsed(data.providers_used || {})
	      setActualCost(data.total_cost_usd || 0)
	    } catch (err) {
	      setError(err instanceof Error ? err.message : 'Failed to fetch results')
	    } finally {
	      setIsProcessing(false)
	    }
	  }

  // Cancel job
	  const cancelJob = async () => {
	    if (!jobId) return

	    try {
	      await fetch(API_ENDPOINTS.batch.cancel(jobId), {
	        method: 'POST',
	        headers: await getDefaultHeaders(),
	      })
	      stopPolling()
	      setIsProcessing(false)
	    } catch (err) {
	      console.error('Error cancelling job:', err)
	    }
	  }

  // Download CSV template
  const downloadTemplate = () => {
    const template = 'topic,keywords,tone\n"Example blog topic","keyword1,keyword2,keyword3","informative"\n"Another topic","seo,marketing","professional"'
    const blob = new Blob([template], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'bulk-generation-template.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const failedCount = results.filter((r) => !r.success).length
  const labelClass = 'block mb-1 font-semibold'
  const field = 'input-field w-full rounded-xs px-3 text-base h-11'

  return (
    <AppShell
      board
      top={
        <PageTop
          plain
          title="Bulk drafts"
          lead="List your topics, set the rules once, and Blog AI writes a draft for each."
        />
      }
    >
      {activationHint && (
        <div className="notice mb-6 flex flex-wrap items-center justify-between gap-3" role="status">
          <p>{activationHint}</p>
          <button type="button" onClick={() => setActivationHint(null)} className="label-link text-sm">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
        <section className="sheet" aria-labelledby="topics-heading">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-border px-5 py-4 sm:px-6">
            <h2 id="topics-heading" className="text-card-title">
              Topics{items.length > 0 ? ` (${items.length})` : ''}
            </h2>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <button type="button" onClick={downloadTemplate} className="label-link text-sm">
                Download CSV template
              </button>
              <input
                name="csv-upload"
                autoComplete="off"
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleFileUpload}
                className="peer sr-only"
                id="csv-upload"
              />
              <label
                htmlFor="csv-upload"
                className="cta-secondary cursor-pointer rounded-xs px-4 py-2 text-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
              >
                Upload CSV
              </label>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="px-5 py-8 sm:px-6">
              <p className="text-section-title">No topics yet</p>
              <p className="mt-2 max-w-prose text-muted-foreground">
                Upload a CSV or add topics manually. In the CSV, use one row per topic, with its
                keywords and tone; the template shows the columns.
              </p>
            </div>
          ) : (
            <ol className="divide-y divide-border">
              {items.map((item, index) => {
                const result = results[index]
                return (
                  <li key={item.localId} className="px-5 py-5 sm:px-6">
                    <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_2.75rem] gap-x-3 gap-y-3">
                      <span className="pt-2.5 font-bold tabular-nums" aria-hidden="true">
                        {index + 1}
                      </span>
                      <input
                        name="topic"
                        autoComplete="off"
                        type="text"
                        aria-label={`Topic ${index + 1}`}
                        value={item.topic}
                        onChange={(e) => updateItem(index, 'topic', e.target.value)}
                        placeholder="Enter topic…"
                        disabled={isProcessing}
                        className={field}
                      />
                      <button
                        type="button"
                        aria-label={`Remove item ${index + 1}`}
                        onClick={() => removeItem(index)}
                        disabled={isProcessing}
                        className="inline-flex size-11 items-center justify-center rounded-xs text-muted-foreground hover:bg-destructive-muted hover:text-destructive disabled:opacity-50"
                      >
                        <TrashIcon aria-hidden="true" className="size-5" />
                      </button>
                      <div className="col-start-2 grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
                        <input
                          name="keywords"
                          autoComplete="off"
                          type="text"
                          aria-label={`Keywords for topic ${index + 1}`}
                          value={item.keywords.join(', ')}
                          onChange={(e) => updateItem(index, 'keywords', e.target.value)}
                          placeholder="Keywords, separated by commas"
                          disabled={isProcessing}
                          className={field}
                        />
                        <select
                          name="tone"
                          aria-label={`Tone for topic ${index + 1}`}
                          value={item.tone}
                          onChange={(e) => updateItem(index, 'tone', e.target.value)}
                          disabled={isProcessing}
                          className={field}
                        >
                          {TONE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {result && (
                        <p
                          className={`col-start-2 font-semibold ${
                            result.success ? 'text-success' : 'text-destructive'
                          }`}
                        >
                          {result.success
                            ? `Generated: ${result.content?.title}`
                            : `Error: ${result.error}`}
                        </p>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-6">
            <button
              type="button"
              onClick={addItem}
              disabled={isProcessing}
              className="cta-secondary rounded-xs px-4 py-2 text-sm"
            >
              Add topic
            </button>
            {items.length > 0 && !isProcessing && (
              <button
                type="button"
                onClick={() => {
                  setItems([])
                  setResults([])
                  setStatus(null)
                }}
                className="label-link text-sm"
              >
                Clear all
              </button>
            )}
          </div>
        </section>

        <div className="space-y-6 lg:sticky lg:top-32">
          <section className="sheet p-5 sm:p-6" aria-labelledby="run-heading">
            <h2 id="run-heading" className="text-card-title">
              This run
            </h2>

            <div className="mt-5 space-y-5">
              <div>
                <label htmlFor="provider-strategy" className={labelClass}>
                  Provider strategy
                </label>
                <select
                  name="provider-strategy"
                  id="provider-strategy"
                  aria-describedby="provider-strategy-hint"
                  value={providerStrategy}
                  onChange={(e) => {
                    setProviderStrategy(e.target.value as ProviderStrategy)
                    setCostEstimate(null)
                  }}
                  disabled={isProcessing}
                  className={field}
                >
                  {STRATEGY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <p id="provider-strategy-hint" className="mt-1 text-sm text-muted-foreground">
                  {STRATEGY_OPTIONS.find((s) => s.value === providerStrategy)?.description}
                </p>
              </div>

              {providerStrategy === 'single' && (
                <div>
                  <label htmlFor="preferred-provider" className={labelClass}>
                    Provider
                  </label>
                  <select
                    name="preferred-provider"
                    id="preferred-provider"
                    value={preferredProvider}
                    onChange={(e) => {
                      setProviderTouched(true)
                      setPreferredProvider(e.target.value as LlmProviderType)
                      setCostEstimate(null)
                    }}
                    disabled={isProcessing}
                    className={field}
                  >
                    {availableProviders.map((p) => {
                      const meta = PROVIDER_META[p]
                      const model = llmConfig?.models?.[p]
                      const label = `${meta?.label || p}${model ? ` (${model})` : ''} (${meta?.cost || ''})`
                      return (
                        <option key={p} value={p}>
                          {label.trim()}
                        </option>
                      )
                    })}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="default-tone" className={labelClass}>
                  Tone for new topics
                </label>
                <select
                  name="default-tone"
                  id="default-tone"
                  value={sharedTone}
                  onChange={(e) => setSharedTone(e.target.value)}
                  disabled={isProcessing}
                  className={field}
                >
                  {TONE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="parallel-limit" className={labelClass}>
                  Drafts at once
                </label>
                <select
                  name="parallel-limit"
                  id="parallel-limit"
                  value={parallelLimit}
                  onChange={(e) => setParallelLimit(Number(e.target.value))}
                  disabled={isProcessing}
                  className={field}
                >
                  {[1, 2, 3, 5, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} at a time
                    </option>
                  ))}
                </select>
              </div>

              <fieldset className="space-y-1">
                <legend className="sr-only">For every draft</legend>
                {(
                  [
                    ['useResearch', 'Use web research', useResearch, setWantsResearch],
                    ['proofread', 'Proofread each draft', proofread, setProofread],
                    ['humanize', 'Humanize each draft', humanize, setHumanize],
                  ] as const
                ).map(([name, label, checked, set]) => (
                  <label key={name} className="flex min-h-11 items-center gap-3">
                    <input
                      name={name}
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => set(e.target.checked)}
                      disabled={isProcessing || (name === 'useResearch' && Boolean(noResearch))}
                      aria-describedby={name === 'useResearch' && noResearch ? 'no-research' : undefined}
                      className="size-5 accent-foreground"
                    />
                    {label}
                  </label>
                ))}
                {noResearch && (
                  <p id="no-research" className="text-muted-foreground">
                    {noResearch}
                  </p>
                )}
              </fieldset>
            </div>

            {costEstimate && items.length > 0 && !isProcessing && (
              <div className="mt-5 border-t border-border pt-5">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-semibold">Estimated cost</h3>
                  <span className="text-2xl font-extrabold tracking-tight tabular-nums">
                    {formatCurrency(costEstimate.estimated_cost_usd, 4)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  About {formatNumber(costEstimate.estimated_output_tokens)} tokens,{' '}
                  {Math.round(costEstimate.confidence * 100)}% confidence
                </p>
                {costEstimate.provider_recommendations.length > 1 && (
                  <dl className="mt-3 divide-y divide-border border-y border-border text-sm">
                    {costEstimate.provider_recommendations.slice(0, 3).map((rec) => (
                      <div key={rec.provider} className="flex justify-between gap-4 py-2">
                        <dt>{rec.display_name}</dt>
                        <dd className="tabular-nums">{formatCurrency(rec.estimated_cost, 4)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}

            {status && isProcessing && (
              <div className="mt-5 border-t border-border pt-5" role="status">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-semibold">
                    {status.completed_items} of {status.total_items} written
                  </h3>
                  <span className="text-sm capitalize text-muted-foreground">{status.status}</span>
                </div>
                <Meter value={status.progress_percentage} className="mt-3 h-3" />
                {status.failed_items > 0 && (
                  <p className="mt-2 text-sm font-semibold text-destructive">
                    {status.failed_items} failed
                  </p>
                )}
                <dl className="mt-3 space-y-1 text-sm">
                  {Object.entries(providersUsed).map(([provider, count]) => (
                    <div key={provider} className="flex justify-between gap-4">
                      <dt className="capitalize text-muted-foreground">{provider}</dt>
                      <dd className="tabular-nums">{count}</dd>
                    </div>
                  ))}
                  {actualCost > 0 && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Cost so far</dt>
                      <dd className="tabular-nums">{formatCurrency(actualCost, 4)}</dd>
                    </div>
                  )}
                </dl>
              </div>
            )}

            <div className="mt-6 space-y-3">
              {!canGenerate && (
                <p className="notice">
                  Usage limit reached.{' '}
                  <Link href="/pricing" className="font-semibold underline underline-offset-2">
                    Upgrade your plan
                  </Link>{' '}
                  to continue.
                </p>
              )}
              {error && (
                <div role="alert" className="border-l-4 border-destructive bg-destructive-muted p-3">
                  <p className="text-destructive">{error}</p>
                  <button
                    type="button"
                    onClick={() => setError(null)}
                    className="mt-1 text-sm font-semibold text-destructive underline underline-offset-2"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              {isProcessing ? (
                <button
                  type="button"
                  onClick={cancelJob}
                  className="cta-secondary h-12 w-full rounded-xs px-4 text-base"
                >
                  Stop this run
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startGeneration}
                  disabled={items.length === 0 || !canGenerate}
                  className="cta-primary h-12 w-full rounded-xs px-4 text-base"
                >
                  {items.length === 0
                    ? 'Generate drafts'
                    : `Generate ${items.length} draft${items.length !== 1 ? 's' : ''}`}
                </button>
              )}
              {failedCount > 0 && !isProcessing && (
                <button
                  type="button"
                  onClick={retryFailed}
                  className="cta-secondary h-12 w-full rounded-xs px-4 text-base"
                >
                  Retry {failedCount} failed
                </button>
              )}
              {results.length > 0 && (
                <div>
                  <button
                    type="button"
                    aria-expanded={showExportMenu}
                    onClick={() => setShowExportMenu(!showExportMenu)}
                    className="cta-secondary h-12 w-full rounded-xs px-4 text-base"
                  >
                    Export results
                  </button>
                  {showExportMenu && (
                    <ul className="mt-2 divide-y divide-border border border-border">
                      {EXPORT_OPTIONS.map((option) => (
                        <li key={option.value}>
                          <button
                            type="button"
                            onClick={() => exportResults(option.value)}
                            className="flex min-h-11 w-full items-center px-4 py-2 text-left hover:bg-accent"
                          >
                            {option.label}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </section>

          <UsageIndicator />

        </div>
      </div>
    </AppShell>
  )
}

export default function BulkGenerationPageClient() {
  return useBulkGenerationPageView()
}
