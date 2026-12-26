'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { ChartBarIcon } from '@heroicons/react/24/outline'
import { UsageStats, UsageCheckResponse, TIER_DISPLAY } from '../types/usage'
import { API_ENDPOINTS, getDefaultHeaders } from '../lib/api'
import { Meter } from './ui/Meter'

interface UsageIndicatorProps {
  compact?: boolean
  showUpgradePrompt?: boolean
  onLimitReached?: () => void
}

export default function UsageIndicator({
  compact = false,
  showUpgradePrompt = true,
  onLimitReached,
}: UsageIndicatorProps) {
  const [usage, setUsage] = useState<UsageStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showDetails, setShowDetails] = useState(false)

  const consecutiveErrors = useRef(0)

  const fetchUsageStats = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(API_ENDPOINTS.usage.stats, {
        headers: await getDefaultHeaders(),
        signal,
      })

      if (!response.ok) {
        throw new Error('Failed to fetch usage stats')
      }

      const data = (await response.json()) as UsageStats
      setUsage(data)
      setError(null)
      consecutiveErrors.current = 0
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      console.error('Error fetching usage stats:', err)
      setError('Unable to load usage')
      consecutiveErrors.current += 1
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchUsageStats(controller.signal)
    const interval = setInterval(() => {
      if (consecutiveErrors.current >= 3) return
      fetchUsageStats(controller.signal)
    }, 30000)
    return () => {
      controller.abort()
      clearInterval(interval)
    }
  }, [fetchUsageStats])

  useEffect(() => {
    if (!usage || !onLimitReached) return
    const atLimit =
      usage.is_quota_exceeded ||
      (usage.daily_limit !== -1 && usage.daily_remaining <= 0) ||
      (usage.quota_limit !== -1 && usage.remaining <= 0)
    if (atLimit) onLimitReached()
  }, [usage, onLimitReached])

  if (loading) {
    return (
      <div className="animate-pulse flex items-center gap-2">
        <div className="h-4 w-4 bg-border rounded-xs" />
        <div className="h-4 w-16 bg-border rounded-xs" />
      </div>
    )
  }

  if (error || !usage) {
    return null // Silently hide if there's an error
  }

  const isDailyUnlimited = usage.daily_limit === -1
  const isMonthlyUnlimited = usage.quota_limit === -1
  const dailyPercentUsed = isDailyUnlimited || usage.daily_limit <= 0
    ? 0
    : (usage.daily_usage / usage.daily_limit) * 100
  const monthlyPercentUsed = typeof usage.percentage_used === 'number'
    ? usage.percentage_used
    : (!isMonthlyUnlimited && usage.quota_limit > 0 ? (usage.current_usage / usage.quota_limit) * 100 : 0)

  const isNearLimit = (!isDailyUnlimited && dailyPercentUsed >= 80) || (!isMonthlyUnlimited && monthlyPercentUsed >= 80)
  const isAtLimit =
    usage.is_quota_exceeded ||
    (!isDailyUnlimited && usage.daily_remaining <= 0) ||
    (!isMonthlyUnlimited && usage.remaining <= 0)

  // Compact version for header
  if (compact) {
    const compactLabel = (() => {
      if (isDailyUnlimited && isMonthlyUnlimited) return 'Unlimited'
      if (!isDailyUnlimited) return `${usage.daily_remaining}/${usage.daily_limit}`
      // Daily unlimited, show monthly remaining.
      return isMonthlyUnlimited ? 'Unlimited' : `${usage.remaining}/${usage.quota_limit}`
    })()

    return (
      <div className="relative">
        <button
          onClick={() => setShowDetails(!showDetails)}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xs transition-colors ${
            isAtLimit
              ? 'bg-destructive-muted text-destructive hover:bg-destructive-muted'
              : isNearLimit
              ? 'bg-accent text-foreground hover:bg-accent'
              : 'bg-muted text-foreground hover:bg-border'
          }`}
        >
          <ChartBarIcon aria-hidden="true" className="h-4 w-4" />
          <span className="text-sm font-medium">{compactLabel}</span>
        </button>

        <>
          {showDetails && (
            <div
              className="sheet absolute right-0 mt-2 w-72 p-4 z-50"
            >
              <UsageDetails usage={usage} showUpgradePrompt={showUpgradePrompt} />
            </div>
          )}
        </>
      </div>
    )
  }

  // Full version
  return (
    <div className="sheet p-4">
      <UsageDetails usage={usage} showUpgradePrompt={showUpgradePrompt} />
    </div>
  )
}

interface UsageDetailsProps {
  usage: UsageStats
  showUpgradePrompt: boolean
}

function UsageDetails({ usage, showUpgradePrompt }: UsageDetailsProps) {
  const tierDisplay = TIER_DISPLAY[usage.tier]
  const isDailyUnlimited = usage.daily_limit === -1
  const isMonthlyUnlimited = usage.quota_limit === -1
  const dailyPercentUsed = isDailyUnlimited || usage.daily_limit <= 0
    ? 0
    : (usage.daily_usage / usage.daily_limit) * 100
  const monthlyPercentUsed = typeof usage.percentage_used === 'number'
    ? usage.percentage_used
    : (!isMonthlyUnlimited && usage.quota_limit > 0 ? (usage.current_usage / usage.quota_limit) * 100 : 0)

  const isNearLimit = (!isDailyUnlimited && dailyPercentUsed >= 80) || (!isMonthlyUnlimited && monthlyPercentUsed >= 80)
  const isAtLimit =
    usage.is_quota_exceeded ||
    (!isDailyUnlimited && usage.daily_remaining <= 0) ||
    (!isMonthlyUnlimited && usage.remaining <= 0)

  return (
    <div className="space-y-4">
      {/* Header with tier badge */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-foreground">Usage</span>
        </div>
        <span
          className="font-semibold"
        >
          {tierDisplay.name}
        </span>
      </div>

      {/* Daily usage */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Today</span>
          {isDailyUnlimited ? (
            <span className="font-medium text-foreground">Unlimited</span>
          ) : (
            <span className="font-medium text-foreground">
              {usage.daily_usage} / {usage.daily_limit}
            </span>
          )}
        </div>
        {!isDailyUnlimited && (
          <Meter value={dailyPercentUsed} fill={isAtLimit ? 'bg-mark' : 'bg-foreground'} />
        )}
      </div>

      {/* Monthly usage */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">This period</span>
          {isMonthlyUnlimited ? (
            <span className="font-medium text-foreground">Unlimited</span>
          ) : (
            <span className="font-medium text-foreground">
              {usage.current_usage} / {usage.quota_limit}
            </span>
          )}
        </div>
        {!isMonthlyUnlimited && (
          <Meter value={monthlyPercentUsed} fill={monthlyPercentUsed >= 100 ? 'bg-mark' : 'bg-foreground'} />
        )}
      </div>

      {/* Warning message */}
      {isAtLimit && (
        <div className="flex items-start gap-2 p-3 bg-destructive-muted rounded-xs border border-destructive/30">
          <div className="text-sm">
            <p className="font-medium text-destructive">Limit reached</p>
            <p className="text-destructive">
              Upgrade to continue generating content
            </p>
          </div>
        </div>
      )}

      {isNearLimit && !isAtLimit && (
        <div className="flex items-start gap-2 p-3 bg-accent rounded-xs border border-border">
          <div className="text-sm">
            <p className="font-medium text-foreground">Running low</p>
            <p className="text-foreground">
              {!isDailyUnlimited
                ? `${usage.daily_remaining} generations remaining today`
                : !isMonthlyUnlimited
                ? `${usage.remaining} generations remaining this period`
                : 'Unlimited usage'}
            </p>
          </div>
        </div>
      )}

      {/* Upgrade prompt */}
      {showUpgradePrompt && usage.tier !== 'pro' && usage.tier !== 'business' && (
        <Link
          href="/pricing"
          className="cta-primary gap-2 w-full py-2 px-4 text-sm rounded-xs"
        >
          {usage.tier === 'free' ? 'Upgrade to Starter' : 'Upgrade to Pro'}
        </Link>
      )}

      {/* Reset time */}
      <p className="text-sm text-muted-foreground text-center">
        Resets daily at midnight UTC
      </p>
    </div>
  )
}

/**
 * May the user generate now? When not, `message` is the API's own words for
 * which limit was hit and when it resets (null if it sent none).
 */
export interface UsageCheckResult {
  allowed: boolean
  message: string | null
}

const ALLOWED: UsageCheckResult = { allowed: true, message: null }

async function quotaErrorMessage(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json()
    const error = body && typeof body === 'object' ? (body as { error?: unknown }).error : null
    return typeof error === 'string' && error ? error : null
  } catch (err) {
    console.error('Unreadable quota response:', err)
    return null
  }
}

// Export a hook for checking usage before generation
export function useUsageCheck() {
  const [canGenerate, setCanGenerate] = useState(true)
  const [remaining, setRemaining] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)

  const checkUsage = async (): Promise<UsageCheckResult> => {
    setLoading(true)
    try {
      const response = await fetch(API_ENDPOINTS.usage.check, {
        headers: await getDefaultHeaders(),
      })

      if (response.status === 429) {
        setCanGenerate(false)
        setRemaining(0)
        return { allowed: false, message: await quotaErrorMessage(response) }
      }

      if (!response.ok) {
        // Allow generation if we can't check (fail open for dev mode)
        return ALLOWED
      }

      const data = (await response.json()) as Partial<UsageCheckResponse>
      setCanGenerate(!!data.has_quota)
      // Prefer daily remaining if present; fallback to period remaining.
      const rem =
        typeof data.daily_remaining === 'number'
          ? data.daily_remaining
          : typeof data.remaining === 'number'
          ? data.remaining
          : null
      setRemaining(rem)
      return { allowed: !!data.has_quota, message: null }
    } catch (err) {
      console.error('Error checking usage:', err)
      // Fail open for development
      return ALLOWED
    } finally {
      setLoading(false)
    }
  }

  return { canGenerate, remaining, loading, checkUsage }
}
