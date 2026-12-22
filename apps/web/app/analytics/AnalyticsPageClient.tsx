'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { BarChart, TimelineChart } from '../../components/analytics'
import {
  getOverviewStats,
  getToolUsageStats,
  getTimelineData,
  getCategoryBreakdown,
} from '../../lib/analytics-api'
import type {
  OverviewStats,
  ToolUsageStat,
  TimelineDataPoint,
  CategoryBreakdown,
  TimeRangeOption,
} from '../../types/analytics'
import { TIME_RANGE_OPTIONS } from '../../types/analytics'
import { formatNumber } from '@/lib/format'

const formatExecutionTime = (ms: number): string => {
  if (ms < 1000) return `${ms}ms`
  return `${formatNumber(ms / 1000, 1)}s`
}

const formatToolName = (toolId: string | null): string => {
  if (!toolId) return 'None yet'
  return toolId
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function overviewFigures(stats: OverviewStats | null) {
  const change = stats?.generationsChange
  return [
    {
      label: 'Drafts made',
      value: formatNumber(stats?.totalGenerations ?? 0),
      note: change
        ? `${change >= 0 ? 'Up' : 'Down'} ${formatNumber(Math.abs(change), 1)}% on the period before`
        : undefined,
    },
    { label: 'Today', value: formatNumber(stats?.activeToday ?? 0) },
    { label: 'Most used tool', value: formatToolName(stats?.popularTool ?? null) },
    {
      label: 'Average wait for a draft',
      value: formatExecutionTime(stats?.averageExecutionTime ?? 0),
    },
  ]
}

function useAnalyticsPageView() {
  const [timeRange, setTimeRange] = useState<TimeRangeOption>('30d')
  const [loading, setLoading] = useState(true)
  const [overviewStats, setOverviewStats] = useState<OverviewStats | null>(null)
  const [toolUsage, setToolUsage] = useState<ToolUsageStat[]>([])
  const [timelineData, setTimelineData] = useState<TimelineDataPoint[]>([])
  const [categoryData, setCategoryData] = useState<CategoryBreakdown[]>([])

  const beginAnalyticsLoad = () => {
    setLoading(true)
  }

  const applyAnalyticsPayload = (
    overview: OverviewStats,
    tools: ToolUsageStat[],
    timeline: TimelineDataPoint[],
    categories: CategoryBreakdown[]
  ) => {
    setOverviewStats(overview)
    setToolUsage(tools)
    setTimelineData(timeline)
    setCategoryData(categories)
    setLoading(false)
  }

  const finishAnalyticsLoad = () => {
    setLoading(false)
  }

  useEffect(() => {
    async function fetchData() {
      beginAnalyticsLoad()
      try {
        const [overview, tools, timeline, categories] = await Promise.all([
          getOverviewStats(timeRange),
          getToolUsageStats(timeRange),
          getTimelineData(timeRange),
          getCategoryBreakdown(timeRange),
        ])

        applyAnalyticsPayload(overview, tools, timeline, categories)
      } catch (error) {
        console.error('Failed to fetch analytics data:', error)
        finishAnalyticsLoad()
      }
    }

    fetchData()
  }, [timeRange])

  const isEmpty =
    !loading &&
    overviewStats !== null &&
    overviewStats.totalGenerations === 0 &&
    toolUsage.length === 0 &&
    timelineData.length === 0

  const figures = overviewFigures(overviewStats)

  return (
    <AppShell
      top={
        <PageTop title="Analytics" lead="What you have made, when, and with which tools.">
          <div role="group" aria-label="Period" className="mt-6 inline-flex flex-wrap border-2 border-foreground bg-card">
            {(Object.keys(TIME_RANGE_OPTIONS) as TimeRangeOption[]).map((range) => (
              <button
                key={range}
                type="button"
                aria-pressed={timeRange === range}
                onClick={() => setTimeRange(range)}
                className={`min-h-10 px-3 text-sm font-semibold sm:px-4 ${
                  timeRange === range ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
                }`}
              >
                {TIME_RANGE_OPTIONS[range].label}
              </button>
            ))}
          </div>
        </PageTop>
      }
    >
      {isEmpty ? (
        <div className="max-w-xl">
          <h2 className="text-section-title">Nothing to count yet</h2>
          <p className="mt-3 text-lg text-muted-foreground">
            Write a first draft and it shows up here, along with the tool that made it.
          </p>
          <Link href="/generate" className="cta-primary mt-6 h-12 rounded-xs px-6">
            Write a draft
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <dl
            aria-busy={loading}
            className={`grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4 ${loading ? 'opacity-50' : ''}`}
          >
            {figures.map((figure) => (
              <div key={figure.label} className="border-t-2 border-foreground pt-3">
                <dt className="font-medium text-muted-foreground">{figure.label}</dt>
                <dd className="mt-1 text-3xl leading-tight font-extrabold tracking-tight">
                  {figure.value}
                </dd>
                {figure.note ? <dd className="mt-1 text-sm">{figure.note}</dd> : null}
              </div>
            ))}
          </dl>

          <TimelineChart data={timelineData} title="Drafts a day" loading={loading} />

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <BarChart
              title="By tool"
              loading={loading}
              maxBars={10}
              rows={toolUsage.map((tool) => ({
                id: tool.toolId,
                label: tool.toolName,
                count: tool.count,
                percentage: tool.percentage,
              }))}
            />
            <BarChart
              title="By kind of writing"
              loading={loading}
              rows={categoryData.map((item) => ({
                id: item.category,
                label: formatToolName(item.category),
                count: item.count,
                percentage: item.percentage,
              }))}
            />
          </div>
        </div>
      )}
    </AppShell>
  )
}

export default function AnalyticsPageClient() {
  return useAnalyticsPageView()
}
