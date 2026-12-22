'use client'

import type { ApiEnvelope } from '@/types/api'
import { useState, useMemo, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import TemplateCard from './TemplateCard'
import { FilterBar } from '../ui/FilterBar'
import { Input } from '../ui/Input'
import { EmptyState } from '../ui/EmptyState'
import { Template, TemplateCategory, SAMPLE_TEMPLATES, TEMPLATE_CATEGORIES } from '../../types/templates'
import { getDefaultHeaders } from '../../lib/api'
import { useUrlSearchParam } from '../../hooks/useUrlSearchParam'

interface TemplateGridProps {
  showFilters?: boolean
  showSearch?: boolean
  initialCategory?: TemplateCategory | 'all'
  toolId?: string
}

async function fetchTemplatesFromApi(
  selectedCategory: TemplateCategory | 'all',
  toolId: string | undefined,
  searchQuery: string
): Promise<Template[]> {
  try {
    const params = new URLSearchParams()
    if (selectedCategory !== 'all') {
      params.set('category', selectedCategory)
    }
    if (toolId) {
      params.set('toolId', toolId)
    }
    if (searchQuery) {
      params.set('search', searchQuery)
    }

    const response = await fetch(`/api/templates?${params.toString()}`, {
      headers: await getDefaultHeaders(),
    })
    const data = (await response.json()) as ApiEnvelope<Template[]>

    if (data.success && Array.isArray(data.data)) {
      return data.data
    }
  } catch (error) {
    console.error('Error fetching templates:', error)
  }

  return SAMPLE_TEMPLATES
}

export default function TemplateGrid({
  showFilters = true,
  showSearch = true,
  initialCategory = 'all',
  toolId,
}: TemplateGridProps) {
  const router = useRouter()
  const [templates, setTemplates] = useState<Template[]>(SAMPLE_TEMPLATES)
  // Search and category live in the URL (?q=&category=) for deep links.
  const [searchQuery, setSearchQuery] = useUrlSearchParam<string>('q', '')
  const [categoryParam, setCategoryParam] = useUrlSearchParam<string>('category', '')
  const selectedCategoryOverride = (categoryParam || null) as TemplateCategory | 'all' | null
  const setSelectedCategoryOverride = (next: TemplateCategory | 'all' | null) =>
    setCategoryParam(next ?? '')
  const [loading, setLoading] = useState(false)
  const selectedCategory = selectedCategoryOverride ?? initialCategory

  const beginTemplateLoad = () => {
    setLoading(true)
  }

  const applyLoadedTemplates = (loadedTemplates: Template[]) => {
    setTemplates(loadedTemplates)
    setLoading(false)
  }

  // Fetch templates from API
  useEffect(() => {
    let cancelled = false

    const loadTemplates = async () => {
      beginTemplateLoad()
      const loadedTemplates = await fetchTemplatesFromApi(
        selectedCategory,
        toolId,
        searchQuery
      )

      if (!cancelled) {
        applyLoadedTemplates(loadedTemplates)
      }
    }

    // Debounce search
    const timeoutId = setTimeout(loadTemplates, searchQuery ? 300 : 0)
    return () => {
      cancelled = true
      clearTimeout(timeoutId)
    }
  }, [selectedCategory, toolId, searchQuery])

  // Filter templates locally for immediate feedback
  const filteredTemplates = useMemo(() => {
    let result = templates

    // Filter by category
    if (selectedCategory !== 'all') {
      result = result.filter((t) => t.category === selectedCategory)
    }

    // Filter by search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim()
      result = result.filter(
        (t) =>
          t.name.toLowerCase().includes(query) ||
          t.description?.toLowerCase().includes(query) ||
          t.tags.some((tag) => tag.toLowerCase().includes(query))
      )
    }

    // Filter by tool ID
    if (toolId) {
      result = result.filter((t) => t.toolId === toolId)
    }

    return result
  }, [templates, selectedCategory, searchQuery, toolId])

  // Calculate template counts per category
  const templateCounts = useMemo(() => {
    const counts: Record<TemplateCategory | 'all', number> = {
      all: templates.length,
      marketing: 0,
      saas: 0,
      ecommerce: 0,
      content: 0,
      social: 0,
      email: 0,
      video: 0,
      business: 0,
      other: 0,
    }

    templates.forEach((t) => {
      if (counts[t.category] !== undefined) {
        counts[t.category]++
      }
    })

    return counts
  }, [templates])

  // Grouped under their category, in the order the filter lists them.
  const groups = useMemo(
    () =>
      Object.values(TEMPLATE_CATEGORIES)
        .map((category) => ({
          category,
          templates: filteredTemplates.filter((t) => t.category === category.id),
        }))
        .filter((group) => group.templates.length > 0),
    [filteredTemplates]
  )

  // Handle template use
  const handleUseTemplate = async (template: Template) => {
    // Increment use count
    try {
      await fetch(`/api/templates/${template.id}/use`, { method: 'POST' })
    } catch (error) {
      console.error('Error incrementing template use count:', error)
    }

    // Navigate to tool with preset inputs
    const presetParams = new URLSearchParams()
    presetParams.set('template', template.id)
    presetParams.set('presets', JSON.stringify(template.presetInputs))

    router.push(`/tools/${template.toolId}?${presetParams.toString()}`)
  }

  return (
    <div>
      {showSearch && (
        <div className="max-w-xl">
          <label htmlFor="template-search" className="font-semibold">
            Search templates
          </label>
          <Input
            id="template-search"
            name="searchQuery"
            autoComplete="off"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="mt-2 h-12 text-base"
          />
        </div>
      )}

      {showFilters && (
        <FilterBar
          label="Kind of template"
          className="mt-4"
          value={selectedCategory}
          onChange={setSelectedCategoryOverride}
          options={[
            { id: 'all' as const, label: 'All', count: templateCounts.all },
            ...Object.values(TEMPLATE_CATEGORIES)
              .filter((category) => templateCounts[category.id] > 0 || category.id === selectedCategory)
              .map((category) => ({
                id: category.id,
                label: category.name,
                count: templateCounts[category.id],
              })),
          ]}
        />
      )}

      <p role="status" className="sr-only">
        Showing {filteredTemplates.length} of {templates.length} templates
      </p>

      {filteredTemplates.length > 0 ? (
        <div aria-busy={loading} className={`mt-10 space-y-12 ${loading ? 'opacity-60' : ''}`}>
          {groups.map(({ category, templates: inGroup }) => (
            <section key={category.id} className="grid gap-x-10 md:grid-cols-[13rem_1fr]">
              <h2 className="border-t-2 border-foreground pt-4 pb-2 text-card-title">{category.name}</h2>
              <ul className="md:border-t-2 md:border-foreground">
                {inGroup.map((template) => (
                  <TemplateCard key={template.id} template={template} onUse={handleUseTemplate} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <EmptyState
          className="mt-8"
          title="No templates match"
          action={
            <button
              type="button"
              onClick={() => {
                setSearchQuery('')
                setSelectedCategoryOverride('all')
              }}
              className="cta-secondary h-11 rounded-xs px-5"
            >
              Show all templates
            </button>
          }
        >
          Try a shorter word, or pick another kind.
        </EmptyState>
      )}
    </div>
  )
}
