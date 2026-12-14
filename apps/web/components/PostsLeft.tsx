'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { API_ENDPOINTS, getDefaultHeaders } from '../lib/api'
import type { UsageStats } from '../types/usage'

/**
 * The running head's meter: posts left this month, linked to the plans.
 * Renders nothing until the count arrives, and nothing if it can't load, so a
 * slow or unreachable API never leaves a broken label in the header.
 */
export default function PostsLeft(): React.ReactElement | null {
  const [usage, setUsage] = useState<UsageStats | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    ;(async () => {
      try {
        const response = await fetch(API_ENDPOINTS.usage.stats, {
          headers: await getDefaultHeaders(),
          signal: controller.signal,
        })
        if (response.ok) setUsage((await response.json()) as UsageStats)
      } catch {
        // The meter is optional chrome; the header works without it.
      }
    })()
    return () => controller.abort()
  }, [])

  if (!usage || usage.quota_limit === -1) return null
  const out = usage.remaining <= 0

  return (
    <Link
      href="/pricing"
      className={`label-mono label-link ink-underline hidden px-2 sm:inline-flex ${out ? 'text-destructive' : 'text-foreground'}`}
      title={`${usage.current_usage} of ${usage.quota_limit} posts used this month on ${usage.tier_name}`}
    >
      {out ? 'No posts left' : `${usage.remaining}/${usage.quota_limit} posts left`}
    </Link>
  )
}
