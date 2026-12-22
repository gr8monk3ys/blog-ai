'use client'

import type { ErrorBody } from '@/types/api'
import { useState } from 'react'
import { Dialog } from '@headlessui/react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'
import type { ToastOptions } from '../../../hooks/useToast'
import type { SocialPlatform } from '../../../types/social'
import { PLATFORM_CONFIG } from '../../../types/social'

interface ConnectAccountModalProps {
  onClose: () => void
  onConnected: () => void
  showToast: (opts: ToastOptions) => void
}

const PLATFORMS: SocialPlatform[] = ['twitter', 'linkedin', 'facebook', 'instagram']

export default function ConnectAccountModal({ onClose, onConnected, showToast }: ConnectAccountModalProps) {
  const [connecting, setConnecting] = useState<SocialPlatform | null>(null)

  async function handleConnect(platform: SocialPlatform) {
    setConnecting(platform)

    try {
      const headers = await getDefaultHeaders()
      const res = await fetch(API_ENDPOINTS.social.connectAccount(platform), {
        method: 'POST',
        headers,
        body: JSON.stringify({ redirect_uri: `${window.location.origin}/social/callback` }),
      })

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as ErrorBody
        throw new Error(errData?.detail || errData?.error || `HTTP ${res.status}`)
      }

      const data = (await res.json()) as { authorization_url?: string }
      const authUrl = data.authorization_url

      if (!authUrl) throw new Error('No authorization URL returned.')

      // Open OAuth in popup
      const popup = window.open(authUrl, 'social-auth', 'width=600,height=700,scrollbars=yes')

      // Listen for callback message
      const handler = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return
        if (event.data?.type === 'social-oauth-success') {
          window.removeEventListener('message', handler)
          popup?.close()
          showToast({ message: `${PLATFORM_CONFIG[platform].name} connected!`, variant: 'success' })
          onConnected()
          onClose()
        } else if (event.data?.type === 'social-oauth-error') {
          window.removeEventListener('message', handler)
          popup?.close()
          showToast({ message: event.data.error || 'OAuth failed.', variant: 'error' })
          setConnecting(null)
        }
      }
      window.addEventListener('message', handler)

      // Poll for popup close (fallback)
      const interval = setInterval(() => {
        if (popup?.closed) {
          clearInterval(interval)
          window.removeEventListener('message', handler)
          setConnecting(null)
        }
      }, 1000)
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Failed to initiate OAuth.', variant: 'error' })
      setConnecting(null)
    }
  }

  return (
    // headlessui Dialog: focus trap, Escape and outside-click close, inert
    // background, focus restored on close.
    <Dialog open onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 overlay-scrim" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center overflow-y-auto overscroll-contain p-4">
      <Dialog.Panel className="sheet relative w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-6">
          <Dialog.Title as="h2" className="text-card-title">
            Connect an account
          </Dialog.Title>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="p-1.5 rounded-xs text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <XMarkIcon aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>

        <ul className="-mx-6 divide-y divide-border border-t border-border">
          {PLATFORMS.map((platform) => (
            <li key={platform}>
              <button
                type="button"
                onClick={() => handleConnect(platform)}
                disabled={connecting !== null}
                className="flex min-h-14 w-full items-center justify-between px-6 py-3 text-left text-lg font-semibold hover:bg-accent disabled:opacity-50"
              >
                {PLATFORM_CONFIG[platform].name}
                {connecting === platform && <span className="text-sm font-normal">Connecting…</span>}
              </button>
            </li>
          ))}
        </ul>
      </Dialog.Panel>
      </div>
    </Dialog>
  )
}
