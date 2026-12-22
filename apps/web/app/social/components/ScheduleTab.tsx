'use client'

import { useState, useEffect, useCallback } from 'react'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'
import type { ToastOptions } from '../../../hooks/useToast'
import type { SocialAccount, ScheduledPost } from '../../../types/social'
import PostComposer from './PostComposer'
import ScheduledPostCard from './ScheduledPostCard'
import type { ConfirmOptions } from '../../../hooks/useConfirmModal'

interface ScheduleTabProps {
  showToast: (opts: ToastOptions) => void
  confirm: (opts: ConfirmOptions) => Promise<boolean>
}

export default function ScheduleTab({ showToast, confirm }: ScheduleTabProps) {
  const [accounts, setAccounts] = useState<SocialAccount[]>([])
  const [posts, setPosts] = useState<ScheduledPost[]>([])
  const [loading, setLoading] = useState(true)

  const fetchData = useCallback(async () => {
    try {
      const headers = await getDefaultHeaders()
      const [accountsRes, postsRes] = await Promise.all([
        fetch(API_ENDPOINTS.social.accounts, { headers }),
        fetch(API_ENDPOINTS.social.scheduledPosts, { headers }),
      ])

      if (accountsRes.ok) {
        const data = (await accountsRes.json()) as SocialAccount[] | { accounts?: SocialAccount[] }
        setAccounts(Array.isArray(data) ? data : data.accounts || [])
      }
      if (postsRes.ok) {
        const data = (await postsRes.json()) as ScheduledPost[] | { posts?: ScheduledPost[] }
        setPosts(Array.isArray(data) ? data : data.posts || [])
      }
    } catch {
      showToast({ message: 'Failed to load schedule data.', variant: 'error' })
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  async function handleCancelPost(postId: string) {
    const confirmed = await confirm({
      title: 'Cancel scheduled post?',
      message: 'The post will not be published. This cannot be undone.',
      variant: 'danger',
      confirmLabel: 'Cancel Post',
    })
    if (!confirmed) return

    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.social.cancelPost(postId), { method: 'DELETE', headers })
      if (!res.ok && res.status !== 204) throw new Error(`HTTP ${res.status}`)
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, status: 'cancelled' as const } : p)))
      showToast({ message: 'Post cancelled.', variant: 'success' })
    } catch {
      showToast({ message: 'Failed to cancel post.', variant: 'error' })
    }
  }

  if (loading) {
    return (
      <div role="status" className="sheet h-64 animate-pulse">
        <span className="sr-only">Loading your schedule</span>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8">
      <PostComposer accounts={accounts} showToast={showToast} onScheduled={fetchData} />

      <section aria-labelledby="scheduled-heading">
        <h2 id="scheduled-heading" className="text-card-title">
          Scheduled posts
        </h2>
        {posts.length === 0 ? (
          <p className="mt-2">Nothing scheduled yet.</p>
        ) : (
          <ul className="sheet mt-4 divide-y divide-border">
            {posts.map((post) => (
              <ScheduledPostCard key={post.id} post={post} onCancel={handleCancelPost} />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
