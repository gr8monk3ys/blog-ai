'use client'

import { useState, useEffect, useCallback } from 'react'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'
import type { ToastOptions } from '../../../hooks/useToast'
import type { ConfirmOptions } from '../../../hooks/useConfirmModal'
import type { SocialAccount } from '../../../types/social'
import { PLATFORM_CONFIG } from '../../../types/social'
import { EmptyState } from '../../../components/ui/EmptyState'
import AccountCard from './AccountCard'
import ConnectAccountModal from './ConnectAccountModal'

interface AccountsTabProps {
  showToast: (opts: ToastOptions) => void
  confirm: (opts: ConfirmOptions) => Promise<boolean>
}

export default function AccountsTab({ showToast, confirm }: AccountsTabProps) {
  const [accounts, setAccounts] = useState<SocialAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)

  const fetchAccounts = useCallback(async () => {
    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.social.accounts, { headers })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as SocialAccount[] | { accounts?: SocialAccount[] }
      setAccounts(Array.isArray(data) ? data : data.accounts || [])
    } catch {
      showToast({ message: 'Failed to load accounts.', variant: 'error' })
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    fetchAccounts()
  }, [fetchAccounts])

  async function handleDisconnect(accountId: string) {
    const account = accounts.find((a) => a.id === accountId)
    const platformName = account ? PLATFORM_CONFIG[account.platform].name : 'this account'

    const confirmed = await confirm({
      title: `Disconnect ${platformName}?`,
      message: 'Scheduled posts for this account will be cancelled.',
      variant: 'danger',
      confirmLabel: 'Disconnect',
    })
    if (!confirmed) return

    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.social.disconnectAccount(accountId), { method: 'DELETE', headers })
      if (!res.ok && res.status !== 204) throw new Error(`HTTP ${res.status}`)
      setAccounts((prev) => prev.filter((a) => a.id !== accountId))
      showToast({ message: 'Account disconnected.', variant: 'success' })
    } catch {
      showToast({ message: 'Failed to disconnect account.', variant: 'error' })
    }
  }

  const connect = (
    <button
      type="button"
      onClick={() => setShowModal(true)}
      className="cta-primary h-11 rounded-xs px-6"
    >
      Connect an account
    </button>
  )

  return (
    <div>
      {loading ? (
        <div role="status" className="sheet h-40 animate-pulse">
          <span className="sr-only">Loading your accounts</span>
        </div>
      ) : accounts.length === 0 ? (
        <EmptyState title="No accounts connected" action={connect}>
          Connect one and you can schedule posts to it from here.
        </EmptyState>
      ) : (
        <>
          <ul className="sheet divide-y divide-border">
            {accounts.map((account) => (
              <AccountCard key={account.id} account={account} onDisconnect={handleDisconnect} />
            ))}
          </ul>
          <div className="mt-6">{connect}</div>
        </>
      )}

      {showModal && (
        <ConnectAccountModal
          onClose={() => setShowModal(false)}
          onConnected={fetchAccounts}
          showToast={showToast}
        />
      )}
    </div>
  )
}
