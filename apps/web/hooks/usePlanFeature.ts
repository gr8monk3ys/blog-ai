'use client'

import { useEffect, useState } from 'react'
import { API_ENDPOINTS, getDefaultHeaders } from '../lib/api'

/**
 * Plan features the API gates, named as in TIER_CONFIGS
 * (apps/api/src/types/usage.py). Books and exports are Starter and up, as
 * /pricing says; `brand_voice` is Pro and up, the tier `require_pro_tier`
 * checks for brand voice, SEO optimize and fact check.
 */
export type PlanFeature = 'book_generation' | 'export_formats' | 'brand_voice'

/** `checking` until the API answers; `locked` only when it says the plan lacks the feature. */
export type PlanFeatureAccess = 'checking' | 'included' | 'locked'

function featureList(body: unknown): unknown[] | null {
  if (typeof body !== 'object' || body === null || !('features_enabled' in body)) return null
  return Array.isArray(body.features_enabled) ? body.features_enabled : null
}

/**
 * Whether the signed-in user's plan includes `feature`, from
 * `GET /api/v1/usage/features`. The API enforces the plan on every request, so
 * a lookup that fails leaves the feature usable rather than hiding it from a
 * paying user: the worst case is the API's own "upgrade" answer.
 */
export function usePlanFeature(feature: PlanFeature): PlanFeatureAccess {
  const [access, setAccess] = useState<PlanFeatureAccess>('checking')

  useEffect(() => {
    const controller = new AbortController()

    const lookUp = async () => {
      try {
        const response = await fetch(API_ENDPOINTS.usage.features, {
          headers: await getDefaultHeaders(),
          signal: controller.signal,
        })
        const features = response.ok ? featureList(await response.json()) : null
        if (controller.signal.aborted) return
        setAccess(features === null || features.includes(feature) ? 'included' : 'locked')
      } catch {
        if (!controller.signal.aborted) setAccess('included')
      }
    }

    void lookUp()
    return () => controller.abort()
  }, [feature])

  return access
}
