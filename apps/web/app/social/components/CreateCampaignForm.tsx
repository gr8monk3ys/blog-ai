'use client'

import type { ErrorBody } from '@/types/api'
import { useState } from 'react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'
import type { ToastOptions } from '../../../hooks/useToast'
import type { SocialAccount, RecurrenceType } from '../../../types/social'
import { PLATFORM_CONFIG } from '../../../types/social'

interface CreateCampaignFormProps {
  accounts: SocialAccount[]
  onClose: () => void
  onSuccess: () => void
  showToast: (opts: ToastOptions) => void
}

export default function CreateCampaignForm({ accounts, onClose, onSuccess, showToast }: CreateCampaignFormProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [text, setText] = useState('')
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([])
  const [scheduledAt, setScheduledAt] = useState('')
  const [recurrence, setRecurrence] = useState<RecurrenceType>('none')
  const [tagsInput, setTagsInput] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  function toggleAccount(accountId: string) {
    setSelectedAccountIds((prev) =>
      prev.includes(accountId) ? prev.filter((id) => id !== accountId) : [...prev, accountId]
    )
  }

  function addTag() {
    const tag = tagsInput.trim()
    if (tag && !tags.includes(tag)) {
      setTags((prev) => [...prev, tag])
      setTagsInput('')
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (selectedAccountIds.length === 0) {
      showToast({ message: 'Select at least one account.', variant: 'warning' })
      return
    }

    setSaving(true)
    try {
      const headers = await getDefaultHeaders()
      const platforms = selectedAccountIds.map((accountId) => {
        const account = accounts.find((a) => a.id === accountId)
        return {
          platform: account?.platform,
          account_id: accountId,
          stagger_minutes: 0,
        }
      })

      const body: Record<string, unknown> = {
        name,
        content: { text },
        platforms,
        recurrence,
      }
      if (description) body.description = description
      if (scheduledAt) body.scheduled_at = new Date(scheduledAt).toISOString()
      if (tags.length > 0) body.tags = tags

      const res = await fetch(API_ENDPOINTS.social.campaigns, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as ErrorBody
        throw new Error(errData?.detail || errData?.error || `HTTP ${res.status}`)
      }

      showToast({ message: 'Campaign created!', variant: 'success' })
      onSuccess()
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Failed to create campaign.', variant: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="sheet p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-card-title">New campaign</h2>
        <button
          aria-label="Close"
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-xs text-muted-foreground hover:text-foreground hover:bg-muted"
        >
          <XMarkIcon aria-hidden="true" className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="camp-name" className="block mb-1.5 font-semibold">
              Campaign name
            </label>
            <input
              name="camp-name"
              autoComplete="name"
              id="camp-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Q1 product launch…"
              className="input-field w-full rounded-xs px-3 text-base h-11"
              required
            />
          </div>
          <div>
            <label htmlFor="camp-desc" className="block mb-1.5 font-semibold">
              Description
            </label>
            <input
              name="camp-desc"
              autoComplete="off"
              id="camp-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Posts for the spring campaign…"
              className="input-field w-full rounded-xs px-3 text-base h-11"
            />
          </div>
        </div>

        {/* Content */}
        <div>
          <label htmlFor="camp-text" className="block mb-1.5 font-semibold">
            Post content
          </label>
          <textarea
            name="camp-text"
            autoComplete="off"
            id="camp-text"
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Content to share across platforms…"
            className="input-field w-full rounded-xs px-3 text-base py-2.5"
            required
          />
        </div>

        {/* Account selection */}
        <div>
          <p
            id="campaign-platforms-label"
            className="mb-1 font-semibold"
          >
            Post to
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="campaign-platforms-label">
            {accounts.length === 0 && <p>Connect an account first, then pick it here.</p>}
            {accounts.map((account) => {
              const isSelected = selectedAccountIds.includes(account.id)
              return (
                <label
                  key={account.id}
                  className="flex min-h-11 cursor-pointer items-center gap-3 pr-6"
                >
                  <input
                    type="checkbox"
                    name="campaign-account"
                    checked={isSelected}
                    onChange={() => toggleAccount(account.id)}
                    className="size-5 accent-foreground"
                  />
                  {PLATFORM_CONFIG[account.platform].name}, @{account.username}
                </label>
              )
            })}
          </div>
        </div>

        {/* Schedule + recurrence */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="camp-schedule" className="block mb-1.5 font-semibold">Schedule for</label>
            <input
              name="camp-schedule"
              autoComplete="off"
              id="camp-schedule"
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="input-field w-full rounded-xs px-3 text-base h-11"
            />
          </div>
          <div>
            <label htmlFor="camp-recurrence" className="block mb-1.5 font-semibold">Repeat</label>
            <select
              name="camp-recurrence"
              id="camp-recurrence"
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
              className="input-field w-full rounded-xs px-3 text-base h-11"
            >
              <option value="none">No</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
        </div>

        {/* Tags */}
        <div>
          <label htmlFor="campaign-tags" className="block mb-1.5 font-semibold">Tags</label>
          <div className="flex gap-2">
            <input id="campaign-tags"
              name="tagsInput"
              autoComplete="off"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag() } }}
              placeholder="e.g. marketing…"
              className="input-field flex-1 rounded-xs px-3 text-base h-11"
            />
            <button
              type="button"
              onClick={addTag}
              className="cta-secondary h-11 rounded-xs px-4"
            >
              Add
            </button>
          </div>
          {tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {tags.map((tag) => (
                <span key={tag} className="inline-flex items-center gap-2">
                  {tag}
                  <button
                    type="button"
                    aria-label={`Remove tag ${tag}`}
                    onClick={() => setTags(tags.filter((t) => t !== tag))}
                    className="label-link text-sm"
                  >
                    Remove
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="cta-primary h-12 rounded-xs px-7 text-base"
          >
            {saving ? 'Creating…' : 'Create campaign'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="cta-secondary h-12 rounded-xs px-7 text-base"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
