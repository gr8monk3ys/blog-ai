'use client'

import { useState } from 'react'
import type { OrganizationRole } from '../../types/team'
import { apiFetch, API_ENDPOINTS } from '../../lib/api'

interface InviteFormProps {
  orgId: string
  onInviteSent: () => void
}

const INVITABLE_ROLES: OrganizationRole[] = ['admin', 'member', 'viewer']

export default function InviteForm({ orgId, onInviteSent }: InviteFormProps) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<OrganizationRole>('member')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return

    setLoading(true)
    setError(null)
    setSuccess(false)

    try {
      await apiFetch(API_ENDPOINTS.organizations.invite(orgId), {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), role }),
      })
      setEmail('')
      setSuccess(true)
      onInviteSent()
      setTimeout(() => setSuccess(false), 3000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invite')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="sheet flex flex-wrap items-end gap-3 p-5 sm:p-6">
      <div className="min-w-60 flex-1">
        <label htmlFor="invite-email" className="block font-semibold">
          Invite by email
        </label>
        <input
          name="invite-email"
          autoComplete="email"
          spellCheck={false}
          id="invite-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="input-field mt-1 block w-full rounded-xs px-3 text-base h-11"
          placeholder="colleague@company.com"
          required
        />
      </div>

      <div>
        <label htmlFor="invite-role" className="block font-semibold">
          Role
        </label>
        <select
          name="invite-role"
          id="invite-role"
          value={role}
          onChange={(e) => setRole(e.target.value as OrganizationRole)}
          className="input-field mt-1 block rounded-xs px-3 text-base h-11"
        >
          {INVITABLE_ROLES.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
      </div>

      <button
        type="submit"
        disabled={loading || !email.trim()}
        className="cta-primary h-11 rounded-xs px-5"
      >
        {loading ? 'Sending…' : 'Send invite'}
      </button>

      {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
      {success && <p role="status" className="w-full text-sm text-success">Invite sent.</p>}
    </form>
  )
}
