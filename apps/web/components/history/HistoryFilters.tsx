'use client'

import { FilterBar } from '../ui/FilterBar'
import { ToolCategory, TOOL_CATEGORIES } from '../../types/tools'
import type { HistoryFilters as HistoryFiltersType } from '../../types/history'

interface HistoryFiltersProps {
  filters: HistoryFiltersType
  onFiltersChange: (filters: HistoryFiltersType) => void
  stats?: {
    total: number
    favorites: number
    byCategory: Record<string, number>
  }
}

export default function HistoryFilters({
  filters,
  onFiltersChange,
  stats,
}: HistoryFiltersProps) {
  const hasActiveFilters =
    filters.search ||
    filters.category ||
    filters.favorites_only ||
    filters.date_from ||
    filters.date_to

  return (
    <div>
      <label htmlFor="history-search" className="block font-semibold">
        Search your drafts
      </label>
      <input
        id="history-search"
        name="search"
        autoComplete="off"
        type="search"
        value={filters.search || ''}
        onChange={(e) => onFiltersChange({ ...filters, search: e.target.value || undefined })}
        className="input-field mt-2 block h-12 w-full max-w-xl rounded-xs px-3 text-base"
      />

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <FilterBar
          label="Kind of writing"
          value={filters.category || 'all'}
          onChange={(category: ToolCategory | 'all') =>
            onFiltersChange({ ...filters, category: category === 'all' ? undefined : category })
          }
          options={[
            { id: 'all' as const, label: 'All' },
            ...Object.values(TOOL_CATEGORIES).map((category) => ({
              id: category.id,
              label: category.name,
              count: stats?.byCategory[category.id] || undefined,
            })),
          ]}
        />
        <label className="inline-flex min-h-11 items-center gap-2 font-semibold md:min-h-9">
          <input
            type="checkbox"
            checked={Boolean(filters.favorites_only)}
            onChange={(e) => onFiltersChange({ ...filters, favorites_only: e.target.checked })}
            className="size-4 accent-foreground"
          />
          Favorites only
        </label>
        {hasActiveFilters && (
          <button type="button" onClick={() => onFiltersChange({})} className="label-link">
            Clear filters
          </button>
        )}
      </div>
    </div>
  )
}
