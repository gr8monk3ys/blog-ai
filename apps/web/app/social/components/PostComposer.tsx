'use client'

import type { ErrorBody } from '@/types/api'
import { useState } from 'react'
import Link from 'next/link'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'
import type { ToastOptions } from '../../../hooks/useToast'
import type { SocialPlatform, RecurrenceType, SocialAccount } from '../../../types/social'
import { PLATFORM_CONFIG } from '../../../types/social'
import { EmptyState } from '../../../components/ui/EmptyState'

interface PostComposerProps {
  accounts: SocialAccount[]
  showToast: (opts: ToastOptions) => void
  onScheduled: () => void
}

const RECURRENCE_OPTIONS: { value: RecurrenceType; label: string }[] = [
  { value: 'none', label: 'No' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
]

export default function PostComposer({ accounts, showToast, onScheduled }: PostComposerProps) {
  const [selectedAccountId, setSelectedAccountId] = useState(accounts[0]?.id || '')
  const [text, setText] = useState('')
  const [mediaUrl, setMediaUrl] = useState('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [recurrence, setRecurrence] = useState<RecurrenceType>('none')
  const [loading, setLoading] = useState(false)
  const [suggestingTime, setSuggestingTime] = useState(false)

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId)
  const platform: SocialPlatform | undefined = selectedAccount?.platform
  const maxChars = platform ? PLATFORM_CONFIG[platform].maxChars : 10000
  const charCount = text.length
  const isOverLimit = charCount > maxChars

  async function handleSuggestTime() {
    if (!platform) return
    setSuggestingTime(true)
    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(`${API_ENDPOINTS.social.suggestTime}?platform=${platform}`, { headers })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as { suggested_time?: string }
      if (data.suggested_time) {
        setScheduledAt(data.suggested_time.slice(0, 16))
        showToast({ message: 'Time filled in.', variant: 'success' })
      }
    } catch {
      showToast({ message: 'Couldn’t suggest a time.', variant: 'warning' })
    } finally {
      setSuggestingTime(false)
    }
  }

  async function handleSchedule(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedAccountId || !text.trim() || !scheduledAt) return

    setLoading(true)
    try {
      const headers = await getDefaultHeaders()
      const body: Record<string, unknown> = {
        account_id: selectedAccountId,
        content: { text },
        scheduled_at: new Date(scheduledAt).toISOString(),
        recurrence,
      }

      if (mediaUrl.trim()) {
        body.content = { text, media: [{ url: mediaUrl.trim(), type: 'image' }] }
      }

      const res = await fetch(API_ENDPOINTS.social.schedulePost, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as ErrorBody
        throw new Error(errData?.detail || errData?.error || `HTTP ${res.status}`)
      }

      showToast({ message: 'Post scheduled!', variant: 'success' })
      setText('')
      setMediaUrl('')
      setScheduledAt('')
      setRecurrence('none')
      onScheduled()
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Failed to schedule post.', variant: 'error' })
    } finally {
      setLoading(false)
    }
  }

  if (accounts.length === 0) {
    return (
      <EmptyState
        title="Connect an account first"
        action={
          <Link href="/social?tab=accounts" className="cta-primary h-11 rounded-xs px-6">
            Go to accounts
          </Link>
        }
      >
        Posts need somewhere to go. Once an account is connected, you can write and schedule here.
      </EmptyState>
    )
  }

  const field = 'input-field w-full rounded-xs px-3 text-base'

  return (
    <form onSubmit={handleSchedule} className="sheet space-y-5 p-5 sm:p-6">
      <h2 className="text-card-title">New post</h2>

      <div>
        <label htmlFor="post-account" className="mb-1 block font-semibold">
          Post to
        </label>
        <select
          id="post-account"
          name="selectedAccountId"
          value={selectedAccountId}
          onChange={(e) => setSelectedAccountId(e.target.value)}
          className={`${field} h-11`}
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {PLATFORM_CONFIG[a.platform].name}, @{a.username}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="post-text" className="mb-1 block font-semibold">
          Text
        </label>
        <textarea
          id="post-text"
          name="text"
          autoComplete="off"
          aria-describedby="post-text-count"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`${field} py-2.5`}
          required
        />
        <p
          id="post-text-count"
          className={`mt-1 text-sm tabular-nums ${isOverLimit ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}
        >
          {charCount} of {maxChars} characters
        </p>
      </div>

      <div>
        <label htmlFor="post-media" className="mb-1 block font-semibold">
          Image address <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <input
          id="post-media"
          name="mediaUrl"
          autoComplete="url"
          spellCheck={false}
          type="url"
          value={mediaUrl}
          onChange={(e) => setMediaUrl(e.target.value)}
          placeholder="https://example.com/image.png"
          className={`${field} h-11`}
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <div>
          <label htmlFor="schedule-at" className="mb-1 block font-semibold">
            When
          </label>
          <input
            name="schedule-at"
            autoComplete="off"
            id="schedule-at"
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
            className={`${field} h-11`}
            required
          />
          <button
            type="button"
            onClick={handleSuggestTime}
            disabled={suggestingTime || !platform}
            className="label-link mt-2 text-sm disabled:opacity-50"
          >
            {suggestingTime ? 'Finding a time…' : 'Suggest a time'}
          </button>
        </div>
        <div>
          <label htmlFor="recurrence" className="mb-1 block font-semibold">
            Repeat
          </label>
          <select
            name="recurrence"
            id="recurrence"
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
            className={`${field} h-11`}
          >
            {RECURRENCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        type="submit"
        disabled={loading || !text.trim() || !scheduledAt || isOverLimit}
        className="cta-primary h-12 rounded-xs px-7 text-base"
      >
        {loading ? 'Scheduling…' : 'Schedule post'}
      </button>
    </form>
  )
}
