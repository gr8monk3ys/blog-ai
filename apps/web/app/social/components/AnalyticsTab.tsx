'use client'

import { useState, useEffect } from 'react'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'
import type { Campaign, CampaignAnalytics } from '../../../types/social'
import { PLATFORM_CONFIG } from '../../../types/social'
import { EmptyState } from '../../../components/ui/EmptyState'
import { formatNumber } from '@/lib/format'

export default function AnalyticsTab() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null)
  const [analytics, setAnalytics] = useState<CampaignAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [analyticsLoading, setAnalyticsLoading] = useState(false)

  async function fetchCampaigns() {
    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.social.campaigns, { headers })
      if (res.ok) {
        const data = (await res.json()) as Campaign[] | { campaigns?: Campaign[] }
        const list: Campaign[] = Array.isArray(data) ? data : data.campaigns || []
        setCampaigns(list)
        const first = list[0]
        if (first) {
          setSelectedCampaignId(first.id)
          fetchAnalytics(first.id)
        }
      }
    } catch {
      // Non-critical
    } finally {
      setLoading(false)
    }
  }

  async function fetchAnalytics(campaignId: string) {
    setAnalyticsLoading(true)
    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.social.campaignAnalytics(campaignId), { headers })
      if (res.ok) {
        const data = (await res.json()) as CampaignAnalytics
        setAnalytics(data)
      } else {
        setAnalytics(null)
      }
    } catch {
      setAnalytics(null)
    } finally {
      setAnalyticsLoading(false)
    }
  }

  useEffect(() => {
    fetchCampaigns()
    // Mount-only fetch; fetchCampaigns is intentionally excluded to avoid refetch loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function handleSelectCampaign(id: string) {
    setSelectedCampaignId(id)
    fetchAnalytics(id)
  }

  if (loading || analyticsLoading) {
    return (
      <div role="status" className="sheet h-64 animate-pulse">
        <span className="sr-only">Loading campaign results</span>
      </div>
    )
  }

  if (campaigns.length === 0) {
    return (
      <EmptyState title="No campaign results yet">
        Once a campaign has run, its reach, clicks and engagement show up here.
      </EmptyState>
    )
  }

  const totals: [string, string | number][] = analytics
    ? [
        ['Posts', analytics.total_posts],
        ['Published', analytics.published_posts],
        ['Failed', analytics.failed_posts],
      ]
    : []

  return (
    <div className="space-y-6">
      <div className="max-w-md">
        <label htmlFor="analytics-campaign" className="mb-1 block font-semibold">
          Campaign
        </label>
        <select
          name="analytics-campaign"
          id="analytics-campaign"
          value={selectedCampaignId || ''}
          onChange={(e) => handleSelectCampaign(e.target.value)}
          className="input-field h-11 w-full rounded-xs px-3 text-base"
        >
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {analytics ? (
        <section className="sheet" aria-label="Results">
          <dl className="flex flex-wrap gap-x-12 gap-y-4 p-5 sm:p-6">
            {totals.map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-4xl font-extrabold tracking-tight tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {analytics.stats.length > 0 && (
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full min-w-[40rem] text-left">
                <thead>
                  <tr className="border-b border-border text-sm">
                    {['Platform', 'Impressions', 'Reach', 'Engagements', 'Clicks', 'Engagement rate'].map(
                      (heading, i) => (
                        <th
                          key={heading}
                          scope="col"
                          className={`px-5 py-3 font-semibold sm:px-6 ${i > 0 ? 'text-right' : ''}`}
                        >
                          {heading}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {analytics.stats.map((stat) => (
                    <tr key={stat.platform}>
                      <th scope="row" className="px-5 py-3 font-semibold sm:px-6">
                        {PLATFORM_CONFIG[stat.platform].name}
                      </th>
                      {[
                        formatNumber(stat.impressions),
                        formatNumber(stat.reach),
                        formatNumber(stat.engagements),
                        formatNumber(stat.clicks),
                        `${formatNumber(stat.engagement_rate, 1)}%`,
                      ].map((value, i) => (
                        <td key={i} className="px-5 py-3 text-right tabular-nums sm:px-6">
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <p>No results for this campaign yet.</p>
      )}
    </div>
  )
}
