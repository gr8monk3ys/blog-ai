'use client'

import { useCallback, useState } from 'react'
import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { apiFetch, API_ENDPOINTS } from '../../../lib/api'
import type { KBDocument, KBSearchResult, KBSearchResponse } from '../../../types/knowledge'
import { Meter } from '../../../components/ui/Meter'
import DocumentDetailModal from './DocumentDetailModal'
import { formatNumber } from '@/lib/format'

interface SearchTabProps {
  documents: KBDocument[]
}

export default function SearchTab({ documents }: SearchTabProps) {
  const [query, setQuery] = useState('')
  const [topK, setTopK] = useState(5)
  const [minScore, setMinScore] = useState(0.7)
  const [results, setResults] = useState<KBSearchResult[]>([])
  const [searchTimeMs, setSearchTimeMs] = useState<number | null>(null)
  const [searching, setSearching] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)

  // For document detail modal
  const [selectedDoc, setSelectedDoc] = useState<KBDocument | null>(null)
  const [matchedChunkIds, setMatchedChunkIds] = useState<Set<string>>(new Set())
  const [chunkScores, setChunkScores] = useState<Map<string, number>>(new Map())

  const handleSearch = useCallback(async () => {
    if (!query.trim()) return
    setSearching(true)
    setHasSearched(true)
    try {
      const data = await apiFetch<KBSearchResponse>(API_ENDPOINTS.knowledge.search, {
        method: 'POST',
        body: JSON.stringify({
          query: query.trim(),
          top_k: topK,
          min_score: minScore,
        }),
      })
      setResults(data.results)
      setSearchTimeMs(data.search_time_ms)
    } catch {
      setResults([])
      setSearchTimeMs(null)
    } finally {
      setSearching(false)
    }
  }, [query, topK, minScore])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSearch()
  }

  const openDocDetail = (result: KBSearchResult) => {
    const doc = documents.find((d) => d.id === result.document_id)
    if (!doc) return

    // Collect all matched chunk IDs and scores for this document
    const docResults = results.filter((r) => r.document_id === result.document_id)
    const ids = new Set(docResults.map((r) => r.chunk_id))
    const scores = new Map(docResults.map((r) => [r.chunk_id, r.score]))

    setMatchedChunkIds(ids)
    setChunkScores(scores)
    setSelectedDoc(doc)
  }

  return (
    <div className="space-y-4">
      {/* Search input */}
      <div className="space-y-3">
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
            <MagnifyingGlassIcon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          </div>
          <input
            name="query"
            autoComplete="off"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            className="input-field block w-full pl-11 pr-10 rounded-xs px-3 text-base h-11"
            placeholder="Search your knowledge base…"
            aria-label="Search knowledge base"
          />
          <>
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute inset-y-0 right-0 pr-4 flex items-center text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Clear search"
              >
                <XMarkIcon aria-hidden="true" className="h-5 w-5" />
              </button>
            )}
          </>
        </div>

        {/* Controls row */}
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <label htmlFor="topk" className="text-sm text-muted-foreground">
              Results:
            </label>
            <select
              name="topk"
              id="topk"
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="input-field rounded-xs px-3 text-base h-11"
            >
              {[3, 5, 10, 20].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="minscore" className="text-sm text-muted-foreground">
              Match at least {formatNumber(minScore, 1)}
            </label>
            <input
              name="minscore"
              id="minscore"
              type="range"
              min="0.5"
              max="1.0"
              step="0.05"
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="w-24 accent-primary"
            />
          </div>
          <button
            type="button"
            onClick={handleSearch}
            disabled={!query.trim() || searching}
            className="cta-primary ml-auto px-4 py-2 text-sm rounded-xs"
          >
            {searching ? 'Searching…' : 'Search'}
          </button>
        </div>
      </div>

      {/* Results */}
      {searchTimeMs != null && (
        <div className="flex items-center gap-1 text-sm text-muted-foreground">
          Found {results.length} result{results.length !== 1 ? 's' : ''} in{' '}
          {formatNumber(searchTimeMs, 0)}ms
        </div>
      )}

      {hasSearched && results.length === 0 && !searching && (
        <div className="py-6 text-lg text-muted-foreground">
          <p>Nothing matched. Try other words, or lower the match score.</p>
        </div>
      )}

      {results.length > 0 && (
        <div className="space-y-3">
          {results.map((result, idx) => (
            <div
              key={`${result.chunk_id}-${idx}`}
              className="sheet p-4"
            >
              <div className="flex items-start justify-between gap-3 mb-2">
                <button
                  type="button"
                  onClick={() => openDocDetail(result)}
                  className="text-sm font-medium text-foreground hover:text-foreground text-left"
                >
                  {result.document_title}
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <Meter value={result.score * 100} className="w-16" />
                  <span className="text-sm text-muted-foreground font-medium w-10 text-right">
                    {formatNumber(result.score * 100, 0)}%
                  </span>
                </div>
              </div>
              <p className="text-sm text-foreground line-clamp-3">
                {result.content}
              </p>
              {(result.page_number != null || result.section_title) && (
                <div className="flex items-center gap-2 mt-2 text-sm text-muted-foreground">
                  {result.page_number != null && <span>Page {result.page_number}</span>}
                  {result.section_title && <span>{result.section_title}</span>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <DocumentDetailModal
        document={selectedDoc}
        isOpen={selectedDoc !== null}
        onClose={() => setSelectedDoc(null)}
        onDelete={() => setSelectedDoc(null)}
        matchedChunkIds={matchedChunkIds}
        chunkScores={chunkScores}
      />
    </div>
  )
}
