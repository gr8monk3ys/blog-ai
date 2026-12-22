/**
 * Analytics Types for Blog-AI Dashboard
 */

export interface OverviewStats {
  totalGenerations: number
  totalToolsUsed: number
  activeToday: number
  averageExecutionTime: number
  popularTool: string | null
  generationsChange: number // Percentage change from previous period
}

export interface ToolUsageStat {
  toolId: string
  toolName: string
  category: string
  count: number
  lastUsedAt: string
  percentage: number // Percentage of total usage
}

export interface TimelineDataPoint {
  date: string
  count: number
  label?: string
}

export interface CategoryBreakdown {
  category: string
  count: number
  percentage: number
}

export interface AnalyticsTimeRange {
  start: string
  end: string
  label: string
}

export type TimeRangeOption = '7d' | '30d' | '90d' | 'all'

export const TIME_RANGE_OPTIONS: Record<TimeRangeOption, AnalyticsTimeRange> = {
  '7d': {
    start: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    end: new Date().toISOString(),
    label: 'Last 7 days',
  },
  '30d': {
    start: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
    end: new Date().toISOString(),
    label: 'Last 30 days',
  },
  '90d': {
    start: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString(),
    end: new Date().toISOString(),
    label: 'Last 90 days',
  },
  all: {
    start: new Date(0).toISOString(),
    end: new Date().toISOString(),
    label: 'All time',
  },
}
