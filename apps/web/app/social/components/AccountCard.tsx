'use client'

import type { SocialAccount } from '../../../types/social'
import { PLATFORM_CONFIG } from '../../../types/social'
import { formatDisplayDate } from '@/lib/format'

interface AccountCardProps {
  account: SocialAccount
  onDisconnect: (id: string) => void
}

export default function AccountCard({ account, onDisconnect }: AccountCardProps) {
  const config = PLATFORM_CONFIG[account.platform]

  const name = account.display_name || account.username

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4 sm:px-6">
      <div className="min-w-0">
        <p className="font-semibold">{name}</p>
        <p className="text-sm text-muted-foreground">
          @{account.username} on {config.name}, connected {formatDisplayDate(account.connected_at)}
          {account.last_used_at && `, last used ${formatDisplayDate(account.last_used_at)}`}
        </p>
      </div>
      <div className="flex items-center gap-6 text-sm">
        {!account.is_active && <span className="font-semibold text-warning">Not active</span>}
        <button
          type="button"
          onClick={() => onDisconnect(account.id)}
          className="label-link text-destructive"
          aria-label={`Disconnect ${name}`}
        >
          Disconnect
        </button>
      </div>
    </li>
  )
}
