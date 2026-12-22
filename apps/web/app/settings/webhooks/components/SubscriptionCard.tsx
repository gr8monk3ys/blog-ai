'use client'

import type { WebhookSubscription } from '../../../../types/webhooks'
import type { ToastOptions } from '../../../../hooks/useToast'
import TestWebhookButton from './TestWebhookButton'
import { formatDisplayDate } from '@/lib/format'

interface SubscriptionCardProps {
  subscription: WebhookSubscription
  onEdit: (sub: WebhookSubscription) => void
  onDelete: (id: string) => void
  onToggleActive: (sub: WebhookSubscription) => void
  showToast: (opts: ToastOptions) => void
}

export default function SubscriptionCard({ subscription: sub, onEdit, onDelete, onToggleActive, showToast }: SubscriptionCardProps) {
  const deliveries =
    sub.total_deliveries === 0
      ? 'Nothing sent yet'
      : `${sub.successful_deliveries} of ${sub.total_deliveries} delivered${
          sub.last_delivery_at ? `, last on ${formatDisplayDate(sub.last_delivery_at)}` : ''
        }`

  return (
    <li className="p-5 sm:p-6">
      <p className="font-mono text-base break-all">{sub.target_url}</p>
      {sub.description && <p className="mt-1">{sub.description}</p>}
      <p className="mt-2 text-sm text-muted-foreground">
        <span className={sub.is_active ? 'font-semibold text-success' : 'font-semibold'}>
          {sub.is_active ? 'On' : 'Paused'}
        </span>
        . {deliveries}. Sends {sub.event_types.join(', ')}.
      </p>

      {sub.last_error && (
        <p className="mt-3 border-l-4 border-destructive bg-destructive-muted px-3 py-2 text-destructive">
          Last error: {sub.last_error}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-6">
        <TestWebhookButton subscriptionId={sub.id} showToast={showToast} />
        <button type="button" onClick={() => onToggleActive(sub)} className="label-link">
          {sub.is_active ? 'Pause' : 'Turn on'}
        </button>
        <button type="button" onClick={() => onEdit(sub)} className="label-link">
          Edit
        </button>
        <button
          type="button"
          onClick={() => onDelete(sub.id)}
          className="label-link text-destructive"
        >
          Delete
        </button>
      </div>
    </li>
  )
}
