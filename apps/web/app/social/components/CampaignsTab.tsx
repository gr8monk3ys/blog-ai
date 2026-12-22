'use client'

import { useState, useEffect, useCallback } from 'react'
import { EmptyState } from '../../../components/ui/EmptyState'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'
import type { ToastOptions } from '../../../hooks/useToast'
import type { ConfirmOptions } from '../../../hooks/useConfirmModal'
import type { Campaign, SocialAccount } from '../../../types/social'
import CampaignCard from './CampaignCard'
import CreateCampaignForm from './CreateCampaignForm'

interface CampaignsTabProps {
  showToast: (opts: ToastOptions) => void
  confirm: (opts: ConfirmOptions) => Promise<boolean>
}

export default function CampaignsTab({ showToast, confirm }: CampaignsTabProps) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [accounts, setAccounts] = useState<SocialAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)

  const fetchData = useCallback(async () => {
    try {
      const headers = await getDefaultHeaders()
      const [campaignsRes, accountsRes] = await Promise.all([
        fetch(API_ENDPOINTS.social.campaigns, { headers }),
        fetch(API_ENDPOINTS.social.accounts, { headers }),
      ])

      if (campaignsRes.ok) {
        const data = (await campaignsRes.json()) as Campaign[] | { campaigns?: Campaign[] }
        setCampaigns(Array.isArray(data) ? data : data.campaigns || [])
      }
      if (accountsRes.ok) {
        const data = (await accountsRes.json()) as SocialAccount[] | { accounts?: SocialAccount[] }
        setAccounts(Array.isArray(data) ? data : data.accounts || [])
      }
    } catch {
      showToast({ message: 'Failed to load campaigns.', variant: 'error' })
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  async function handlePause(id: string) {
    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.social.pauseCampaign(id), { method: 'POST', headers })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setCampaigns((prev) => prev.map((c) => (c.id === id ? { ...c, status: 'paused' as const } : c)))
      showToast({ message: 'Campaign paused.', variant: 'success' })
    } catch {
      showToast({ message: 'Failed to pause campaign.', variant: 'error' })
    }
  }

  async function handleResume(id: string) {
    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.social.resumeCampaign(id), { method: 'POST', headers })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setCampaigns((prev) => prev.map((c) => (c.id === id ? { ...c, status: 'active' as const } : c)))
      showToast({ message: 'Campaign resumed.', variant: 'success' })
    } catch {
      showToast({ message: 'Failed to resume campaign.', variant: 'error' })
    }
  }

  async function handleCancel(id: string) {
    const confirmed = await confirm({
      title: 'Cancel campaign?',
      message: 'All scheduled posts in this campaign will be cancelled.',
      variant: 'danger',
      confirmLabel: 'Cancel Campaign',
    })
    if (!confirmed) return

    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.social.cancelCampaign(id), { method: 'DELETE', headers })
      if (!res.ok && res.status !== 204) throw new Error(`HTTP ${res.status}`)
      setCampaigns((prev) => prev.map((c) => (c.id === id ? { ...c, status: 'cancelled' as const } : c)))
      showToast({ message: 'Campaign cancelled.', variant: 'success' })
    } catch {
      showToast({ message: 'Failed to cancel campaign.', variant: 'error' })
    }
  }

  if (loading) {
    return (
      <div role="status" className="sheet h-40 animate-pulse">
        <span className="sr-only">Loading your campaigns</span>
      </div>
    )
  }

  const create = (
    <button
      type="button"
      onClick={() => setShowForm(true)}
      className="cta-primary h-11 rounded-xs px-6"
    >
      New campaign
    </button>
  )

  if (showForm) {
    return (
      <CreateCampaignForm
        accounts={accounts}
        onClose={() => setShowForm(false)}
        onSuccess={() => {
          setShowForm(false)
          fetchData()
        }}
        showToast={showToast}
      />
    )
  }

  return campaigns.length === 0 ? (
    <EmptyState title="No campaigns yet" action={create}>
      A campaign sends one idea to several platforms, with the text adjusted for each.
    </EmptyState>
  ) : (
    <div>
      <ul className="sheet divide-y divide-border">
        {campaigns.map((campaign) => (
          <CampaignCard
            key={campaign.id}
            campaign={campaign}
            onPause={handlePause}
            onResume={handleResume}
            onCancel={handleCancel}
          />
        ))}
      </ul>
      <div className="mt-6">{create}</div>
    </div>
  )
}
