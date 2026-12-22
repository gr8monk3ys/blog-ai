'use client'

import { useMemo } from 'react'
import ToolGroups from './ToolGroups'
import ToolSearch from './ToolSearch'
import { EmptyState } from '../ui/EmptyState'
import { FilterBar } from '../ui/FilterBar'
import { Tool, ToolCategory, SAMPLE_TOOLS } from '../../types/tools'
import { useUrlSearchParam } from '../../hooks/useUrlSearchParam'
import { TOOL_CATEGORIES } from '../../types/tools'

interface ToolGridProps {
  tools?: Tool[]
  showFilters?: boolean
  showSearch?: boolean
  initialCategory?: ToolCategory | 'all'
}

const isToolCategoryParam = (value: string): value is ToolCategory | 'all' =>
  value === 'all' || value in TOOL_CATEGORIES

// Search and filters over the tools grouped by category. Filters live in the
// URL (?q=&category=&free=1) so a filtered view can be shared and survives
// Back/Forward.
export default function ToolGrid({
  tools = SAMPLE_TOOLS,
  showFilters = true,
  showSearch = true,
  initialCategory = 'all',
}: ToolGridProps) {
  const [searchQuery, setSearchQuery] = useUrlSearchParam<string>('q', '')
  const [selectedCategory, setSelectedCategory] = useUrlSearchParam<ToolCategory | 'all'>(
    'category',
    initialCategory,
    isToolCategoryParam
  )
  const [freeParam, setFreeParam] = useUrlSearchParam<'' | '1'>('free', '')
  const showFreeOnly = freeParam === '1'
  const setShowFreeOnly = (next: boolean) => setFreeParam(next ? '1' : '')

  // Filter tools based on search, category, and free filter
  const filteredTools = useMemo(() => {
    let result = tools

    // Filter by category
    if (selectedCategory !== 'all') {
      result = result.filter((tool) => tool.category === selectedCategory)
    }

    // Filter by search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim()
      result = result.filter(
        (tool) =>
          tool.name.toLowerCase().includes(query) ||
          tool.description.toLowerCase().includes(query) ||
          tool.category.toLowerCase().includes(query)
      )
    }

    // Filter by free only
    if (showFreeOnly) {
      result = result.filter((tool) => tool.isFree)
    }

    return result
  }, [tools, selectedCategory, searchQuery, showFreeOnly])

  // Calculate tool counts per category
  const toolCounts = useMemo(() => {
    const counts: Record<ToolCategory | 'all', number> = {
      all: tools.length,
      blog: 0,
      email: 0,
      'social-media': 0,
      business: 0,
      naming: 0,
      video: 0,
      seo: 0,
      rewriting: 0,
    }

    tools.forEach((tool) => {
      counts[tool.category]++
    })

    return counts
  }, [tools])

  return (
    <div>
      {showSearch && (
        <ToolSearch
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          resultCount={searchQuery ? filteredTools.length : undefined}
        />
      )}

      {showFilters && (
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
          <FilterBar
            label="Tool categories"
            value={selectedCategory}
            onChange={setSelectedCategory}
            options={[
              { id: 'all' as const, label: 'All', count: toolCounts.all },
              ...Object.values(TOOL_CATEGORIES).map((category) => ({
                id: category.id,
                label: category.name,
                count: toolCounts[category.id],
              })),
            ]}
          />
          <label className="ml-3 inline-flex min-h-11 items-center gap-2 font-semibold md:ml-0 md:min-h-9">
            <input
              type="checkbox"
              checked={showFreeOnly}
              onChange={(e) => setShowFreeOnly(e.target.checked)}
              className="size-4 accent-foreground"
            />
            Free ones only
          </label>
        </div>
      )}

      <p role="status" className="sr-only">
        Showing {filteredTools.length} of {tools.length} tools
      </p>

      <div className="mt-10">
        {filteredTools.length > 0 ? (
          <ToolGroups tools={filteredTools} />
        ) : (
          <EmptyState
            title="No tools found"
            action={
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setSelectedCategory('all')
                  setShowFreeOnly(false)
                }}
                className="cta-secondary h-11 rounded-xs px-5"
              >
                Show all tools
              </button>
            }
          >
            Try a shorter word, or another category.
          </EmptyState>
        )}
      </div>
    </div>
  )
}
