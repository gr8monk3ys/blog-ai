'use client'

import type { ErrorBody } from '@/types/api'
import { useState } from 'react'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../../lib/api'
import type { ToastOptions } from '../../../../hooks/useToast'
import type { WebhookSubscription, WebhookEventType } from '../../../../types/webhooks'
import EventTypeSelector from './EventTypeSelector'

interface CreateWebhookFormProps {
  editingSubscription: WebhookSubscription | null
  onClose: () => void
  onSuccess: () => void
  showToast: (opts: ToastOptions) => void
}

export default function CreateWebhookForm({ editingSubscription, onClose, onSuccess, showToast }: CreateWebhookFormProps) {
  const isEditing = !!editingSubscription
  const [targetUrl, setTargetUrl] = useState(editingSubscription?.target_url || '')
  const [eventTypes, setEventTypes] = useState<WebhookEventType[]>(editingSubscription?.event_types || [])
  const [secret, setSecret] = useState('')
  const [showSecret, setShowSecret] = useState(false)
  const [description, setDescription] = useState(editingSubscription?.description || '')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    if (eventTypes.length === 0) {
      showToast({ message: 'Select at least one event type.', variant: 'warning' })
      return
    }

    setSaving(true)

    try {
      const headers = await getDefaultHeaders()
      const body: Record<string, unknown> = {
        target_url: targetUrl,
        event_types: eventTypes,
      }
      if (secret) body.secret = secret
      if (description) body.description = description

      let res: Response
      if (isEditing) {
        res = await fetch(API_ENDPOINTS.webhooks.update(editingSubscription.id), {
          method: 'PATCH',
          headers,
          body: JSON.stringify(body),
        })
      } else {
        res = await fetch(API_ENDPOINTS.webhooks.subscribe, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
        })
      }

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as ErrorBody
        throw new Error(errData?.detail || errData?.error || `HTTP ${res.status}`)
      }

      showToast({ message: isEditing ? 'Webhook updated.' : 'Webhook created.', variant: 'success' })
      onSuccess()
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Failed to save webhook.', variant: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="sheet p-5 sm:p-6">
      <h2 className="text-card-title mb-5">{isEditing ? 'Edit webhook' : 'New webhook'}</h2>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* URL */}
        <div>
          <label htmlFor="wh-url" className="block mb-1.5 font-semibold">
            Send events to
          </label>
          <input
            name="wh-url"
            autoComplete="url"
            spellCheck={false}
            id="wh-url"
            type="url"
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
            placeholder="https://example.com/hooks/blog-ai"
            className="input-field w-full font-mono rounded-xs px-3 text-base h-11"
            required
          />
        </div>

        {/* Event types */}
        <fieldset>
          <legend className="mb-2 font-semibold">Which events</legend>
          <EventTypeSelector selected={eventTypes} onChange={setEventTypes} />
        </fieldset>

        {/* Secret */}
        <div>
          <label htmlFor="wh-secret" className="block mb-1.5 font-semibold">
            Signing secret (optional)
          </label>
          <div className="flex items-center gap-4">
            <input
              name="wh-secret"
              autoComplete="off"
              id="wh-secret"
              type={showSecret ? 'text' : 'password'}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder={isEditing ? 'Leave empty to keep the current one' : ''}
              className="input-field h-11 w-full rounded-xs px-3 font-mono text-base"
              maxLength={256}
            />
            <button
              type="button"
              aria-pressed={showSecret}
              aria-label="Show signing secret"
              onClick={() => setShowSecret(!showSecret)}
              className="label-link shrink-0"
            >
              {showSecret ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {/* Description */}
        <div>
          <label htmlFor="wh-desc" className="block mb-1.5 font-semibold">
            Note to yourself (optional)
          </label>
          <input
            name="wh-desc"
            autoComplete="off"
            id="wh-desc"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Copies published posts into the CMS"
            className="input-field w-full rounded-xs px-3 text-base h-11"
            maxLength={500}
          />
        </div>

        {/* Actions */}
        <div className="flex items-center gap-6 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="cta-primary h-11 rounded-xs px-6"
          >
            {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Create webhook'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="label-link"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
