'use client'

import { useState, useEffect, useCallback } from 'react'
import AppShell from '../../../components/AppShell'
import PageTop from '../../../components/PageTop'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Working } from '../../../components/ui/Working'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'
import { useToast } from '../../../hooks/useToast'
import { useConfirmModal } from '../../../hooks/useConfirmModal'
import type { WebhookSubscription } from '../../../types/webhooks'
import SubscriptionCard from './components/SubscriptionCard'
import CreateWebhookForm from './components/CreateWebhookForm'
import EventTypeReference from './components/EventTypeReference'

export default function WebhooksPageClient() {
  const [subscriptions, setSubscriptions] = useState<WebhookSubscription[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingSubscription, setEditingSubscription] = useState<WebhookSubscription | null>(null)
  const { showToast, ToastComponent } = useToast()
  const { confirm, ConfirmModalComponent } = useConfirmModal()

  const fetchSubscriptions = useCallback(async () => {
    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.webhooks.list, { headers })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as WebhookSubscription[] | { subscriptions?: WebhookSubscription[] }
      setSubscriptions(Array.isArray(data) ? data : data.subscriptions || [])
    } catch (err) {
      console.error('Failed to load webhooks:', err)
      setError('Your webhooks didn’t load. Reload the page to try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchSubscriptions()
  }, [fetchSubscriptions])

  async function handleDelete(id: string) {
    const confirmed = await confirm({
      title: 'Delete webhook?',
      message: 'Deliveries to this address stop straight away. This can’t be undone.',
      variant: 'danger',
      confirmLabel: 'Delete',
    })
    if (!confirmed) return

    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.webhooks.delete(id), { method: 'DELETE', headers })
      if (!res.ok && res.status !== 204) throw new Error(`HTTP ${res.status}`)
      setSubscriptions((prev) => prev.filter((s) => s.id !== id))
      showToast({ message: 'Webhook deleted.', variant: 'success' })
    } catch {
      showToast({ message: 'Failed to delete webhook.', variant: 'error' })
    }
  }

  async function handleToggleActive(sub: WebhookSubscription) {
    try {
      const headers = await getDefaultHeaders()
      const endpoint = sub.is_active
        ? API_ENDPOINTS.webhooks.deactivate(sub.id)
        : API_ENDPOINTS.webhooks.activate(sub.id)
      const res = await fetch(endpoint, { method: 'POST', headers })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setSubscriptions((prev) =>
        prev.map((s) => (s.id === sub.id ? { ...s, is_active: !s.is_active } : s))
      )
      showToast({ message: sub.is_active ? 'Webhook deactivated.' : 'Webhook activated.', variant: 'success' })
    } catch {
      showToast({ message: 'Failed to update webhook.', variant: 'error' })
    }
  }

  function handleEdit(sub: WebhookSubscription) {
    setEditingSubscription(sub)
    setShowForm(true)
  }

  function handleFormClose() {
    setShowForm(false)
    setEditingSubscription(null)
  }

  function handleFormSuccess() {
    handleFormClose()
    fetchSubscriptions()
  }

  const addButton = (
    <button
      type="button"
      onClick={() => {
        setEditingSubscription(null)
        setShowForm(true)
      }}
      className="cta-primary h-11 rounded-xs px-5"
    >
      Add webhook
    </button>
  )

  return (
    <AppShell
      board
      width="max-w-4xl"
      top={
        <PageTop
          plain
          width="max-w-4xl"
          title="Webhooks"
          lead="Send an event to your own server or automation when a draft is made, published or fails."
          actions={!showForm && subscriptions.length > 0 ? addButton : undefined}
        />
      }
    >
      {showForm && (
        <div className="mb-8">
          <CreateWebhookForm
            editingSubscription={editingSubscription}
            onClose={handleFormClose}
            onSuccess={handleFormSuccess}
            showToast={showToast}
          />
        </div>
      )}

      {loading ? (
        <Working label="Loading your webhooks" />
      ) : error ? (
        <p
          role="alert"
          className="border-l-4 border-destructive bg-card p-4 font-medium text-destructive"
        >
          {error}
        </p>
      ) : subscriptions.length > 0 ? (
        <ul className="sheet divide-y divide-border">
          {subscriptions.map((sub) => (
            <SubscriptionCard
              key={sub.id}
              subscription={sub}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onToggleActive={handleToggleActive}
              showToast={showToast}
            />
          ))}
        </ul>
      ) : (
        !showForm && (
          <EmptyState title="No webhooks yet" action={addButton}>
            Add an address and Blog AI will post to it as things happen.
          </EmptyState>
        )
      )}

      <EventTypeReference />

      <ToastComponent />
      <ConfirmModalComponent />
    </AppShell>
  )
}
