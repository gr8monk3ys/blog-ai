'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { EmptyState } from '../../components/ui/EmptyState'
import HistoryCard from '../../components/history/HistoryCard'
import HistoryFilters from '../../components/history/HistoryFilters'
import { historyApi } from '../../lib/history-api'
import type { GeneratedContentItem, HistoryFilters as HistoryFiltersType } from '../../types/history'
import { useAuth } from '../../lib/clerk-ui'

function useHistoryPageView() {
  const [items, setItems] = useState<GeneratedContentItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState<HistoryFiltersType>({})
  const [stats, setStats] = useState<{
    total: number
    favorites: number
    byCategory: Record<string, number>
  }>({ total: 0, favorites: 0, byCategory: {} })
  const [hasMore, setHasMore] = useState(false)
  const [isLoadingMore, setIsLoadingMore] = useState(false)

  const { isSignedIn } = useAuth()
  const isAvailable = isSignedIn && historyApi.isAvailable()

  // Fetch history
  const fetchHistory = useCallback(
    async (append = false) => {
      if (!isAvailable) {
        setIsLoading(false)
        return
      }

      try {
        if (append) {
          setIsLoadingMore(true)
        } else {
          setIsLoading(true)
        }
        setError(null)

        const offset = append ? items.length : 0
        const response = await historyApi.getHistory({
          ...filters,
          limit: 20,
          offset,
        })

        if (append) {
          setItems((prev) => [...prev, ...response.items])
        } else {
          setItems(response.items)
        }
        setHasMore(response.has_more)
      } catch (err) {
        console.error('Failed to fetch history:', err)
        setError('Failed to load history. Please try again.')
      } finally {
        setIsLoading(false)
        setIsLoadingMore(false)
      }
    },
    [filters, isAvailable, items.length]
  )

  // Fetch stats
  const fetchStats = useCallback(async () => {
    if (!isAvailable) return

    try {
      const historyStats = await historyApi.getStats()
      setStats({
        total: historyStats.total_generations,
        favorites: historyStats.total_favorites,
        byCategory: historyStats.by_category,
      })
    } catch (err) {
      console.error('Failed to fetch stats:', err)
    }
  }, [isAvailable])

  // Initial load
  useEffect(() => {
    fetchHistory()
    fetchStats()
    // We want to refetch when auth becomes available (Clerk loads / user signs in).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAvailable])

  // Refetch when filters change
  useEffect(() => {
    fetchHistory()
    // Keyed on `filters` only; fetchHistory is a stable closure and including
    // it would re-run the effect on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters])

  // Handle delete
  const handleDelete = useCallback(
    async (id: string) => {
      try {
        await historyApi.deleteGeneration(id)
        setItems((prev) => prev.filter((item) => item.id !== id))
        setStats((prev) => ({
          ...prev,
          total: Math.max(0, prev.total - 1),
        }))
      } catch (err) {
        console.error('Failed to delete:', err)
      }
    },
    []
  )

  // Handle favorite toggle
  const handleFavoriteToggle = useCallback(
    (id: string, newStatus: boolean) => {
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, is_favorite: newStatus } : item
        )
      )
      setStats((prev) => ({
        ...prev,
        favorites: newStatus ? prev.favorites + 1 : Math.max(0, prev.favorites - 1),
      }))
    },
    []
  )

  // Load more
  const handleLoadMore = useCallback(() => {
    fetchHistory(true)
  }, [fetchHistory])

  const empty = filters.favorites_only
    ? { title: 'No favorites yet', body: 'Star a draft to keep it here.' }
    : filters.search || filters.category
      ? { title: 'Nothing matches', body: 'Try a shorter word, or clear the filters.' }
      : { title: 'Nothing written yet', body: 'Every draft you make is kept here, so you can reopen it.' }

  return (
    <AppShell
      top={
        <PageTop
          title="History"
          lead={
            isAvailable && stats.total > 0
              ? `${stats.total} ${stats.total === 1 ? 'draft' : 'drafts'}, newest first.`
              : 'Every draft you have made, newest first.'
          }
        />
      }
    >
      {!isAvailable ? (
        <EmptyState
          title="Sign in to see your drafts"
          action={
            <Link href="/sign-in" className="cta-primary h-12 rounded-xs px-6">
              Sign in
            </Link>
          }
        />
      ) : (
        <>
          <HistoryFilters filters={filters} onFiltersChange={setFilters} stats={stats} />

          {error && (
            <p role="alert" className="mt-6 font-semibold text-destructive">
              {error}
            </p>
          )}

          {isLoading ? (
            <div role="status" className="mt-8 space-y-px">
              <span className="sr-only">Loading your drafts</span>
              {[0, 1, 2, 3].map((n) => (
                <div key={n} aria-hidden="true" className="h-28 animate-pulse border-b border-border bg-muted" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              className="mt-8"
              title={empty.title}
              action={
                <Link href="/generate" className="cta-primary h-12 rounded-xs px-6">
                  Write a draft
                </Link>
              }
            >
              {empty.body}
            </EmptyState>
          ) : (
            <>
              <ul className="mt-8 border-t-2 border-foreground">
                {items.map((item) => (
                  <HistoryCard
                    key={item.id}
                    item={item}
                    onDelete={handleDelete}
                    onFavoriteToggle={handleFavoriteToggle}
                  />
                ))}
              </ul>
              {hasMore && (
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={isLoadingMore}
                  className="cta-secondary mt-8 h-12 rounded-xs px-6"
                >
                  {isLoadingMore ? 'Loading…' : 'Show older drafts'}
                </button>
              )}
            </>
          )}
        </>
      )}
    </AppShell>
  )
}

export default function HistoryPageClient() {
  return useHistoryPageView()
}
