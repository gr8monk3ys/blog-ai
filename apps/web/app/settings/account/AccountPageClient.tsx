'use client'

import { useState } from 'react'
import Link from 'next/link'
import AppShell from '../../../components/AppShell'
import PageTop from '../../../components/PageTop'
import { Input } from '../../../components/ui/Input'

const CONFIRM_WORD = 'DELETE'

type State = 'idle' | 'deleting' | 'deleted'

export default function AccountPageClient() {
  const [typed, setTyped] = useState('')
  const [state, setState] = useState<State>('idle')
  const [error, setError] = useState<string | null>(null)

  async function deleteAccount() {
    setState('deleting')
    setError(null)
    try {
      const res = await fetch('/api/account', { method: 'DELETE' })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(body?.error || 'Your account was not deleted. Please try again.')
      }
      setState('deleted')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your account was not deleted. Please try again.')
      setState('idle')
    }
  }

  if (state === 'deleted') {
    return (
      <AppShell board width="max-w-2xl" top={<PageTop plain width="max-w-2xl" title="Your account is deleted" />}>
        <p className="leading-relaxed text-muted-foreground">
          Your writing, brand voices, chats and files are gone, and any subscription is cancelled. You
          won’t be charged again.
        </p>
        <Link href="/" className="cta-primary mt-8 inline-flex h-11 items-center rounded-xs px-5">
          Back to the home page
        </Link>
      </AppShell>
    )
  }

  const confirmed = typed.trim() === CONFIRM_WORD

  return (
    <AppShell
      board
      width="max-w-2xl"
      top={<PageTop plain width="max-w-2xl" title="Your account" lead="Delete your account and everything you made with it." />}
    >
      <section aria-labelledby="delete-heading" className="border border-destructive/60 bg-card p-6">
        <h2 id="delete-heading" className="text-lg font-semibold">
          Delete your account
        </h2>
        <p className="mt-3 leading-relaxed text-muted-foreground">This deletes, for good:</p>
        <ul className="mt-2 list-disc space-y-1 pl-6 leading-relaxed text-muted-foreground">
          <li>your posts, books and everything else you generated</li>
          <li>your brand voices, templates, chats and knowledge files</li>
          <li>your API keys, webhooks and usage history</li>
        </ul>
        <p className="mt-3 leading-relaxed text-muted-foreground">
          Any subscription is cancelled straight away, with no further charges. We keep the record of
          past payments, as the law requires. This can’t be undone.
        </p>

        <label htmlFor="confirm-delete" className="mt-6 block text-sm font-medium">
          Type {CONFIRM_WORD} to confirm
        </label>
        <Input
          id="confirm-delete"
          className="mt-2 max-w-xs"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          disabled={state === 'deleting'}
        />

        {error && (
          <p role="alert" className="mt-4 border-l-4 border-destructive bg-card p-3 font-medium text-destructive">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={deleteAccount}
          disabled={!confirmed || state === 'deleting'}
          className="cta-secondary mt-6 inline-flex h-11 items-center rounded-xs px-5 text-destructive hover:text-destructive disabled:pointer-events-none disabled:opacity-50"
        >
          {state === 'deleting' ? 'Deleting your account…' : 'Delete my account'}
        </button>
      </section>
    </AppShell>
  )
}
