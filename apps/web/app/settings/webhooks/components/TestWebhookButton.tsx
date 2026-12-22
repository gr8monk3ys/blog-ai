'use client'

import type { ErrorBody } from '@/types/api'
import { useState } from 'react'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../../lib/api'
import type { ToastOptions } from '../../../../hooks/useToast'
import type { WebhookTestResponse } from '../../../../types/webhooks'

interface TestWebhookButtonProps {
  subscriptionId: string
  showToast: (opts: ToastOptions) => void
}

export default function TestWebhookButton({ subscriptionId, showToast }: TestWebhookButtonProps) {
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState<WebhookTestResponse | null>(null)

  async function handleTest() {
    setTesting(true)
    setResult(null)

    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.webhooks.test, {
        method: 'POST',
        headers,
        body: JSON.stringify({ subscription_id: subscriptionId, event_type: 'test' }),
      })

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as ErrorBody
        throw new Error(errData?.detail || errData?.error || `HTTP ${res.status}`)
      }

      const data = (await res.json()) as WebhookTestResponse
      setResult(data)

      if (data.success) {
        showToast({ message: `Test delivered (${data.status_code}, ${data.response_time_ms}ms)`, variant: 'success' })
      } else {
        showToast({ message: data.error || 'Test delivery failed.', variant: 'error' })
      }
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Test failed.', variant: 'error' })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={handleTest}
        disabled={testing}
        className="label-link"
      >
        {testing ? 'Sending…' : 'Send a test'}
      </button>
      {result && (
        <span className={`text-sm font-medium ${result.success ? 'text-success' : 'text-destructive'}`}>
          {result.success ? `${result.status_code} (${result.response_time_ms}ms)` : result.error || 'Failed'}
        </span>
      )}
    </div>
  )
}
