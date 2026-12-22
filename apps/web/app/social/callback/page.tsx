'use client'

import type { ErrorBody } from '@/types/api'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'

export default function SocialCallbackPage() {
  const searchParams = useSearchParams()
  const [status, setStatus] = useState<'processing' | 'success' | 'error'>('processing')
  const [errorMessage, setErrorMessage] = useState('')

  function notifyParent(type: 'success' | 'error', error?: string) {
    if (window.opener) {
      window.opener.postMessage(
        { type: type === 'success' ? 'social-oauth-success' : 'social-oauth-error', error },
        window.location.origin
      )
    }
  }

  async function handleCallback() {
    const code = searchParams.get('code')
    const state = searchParams.get('state')
    const error = searchParams.get('error')

    if (error) {
      setStatus('error')
      setErrorMessage(searchParams.get('error_description') || error)
      notifyParent('error', error)
      return
    }

    if (!code || !state) {
      setStatus('error')
      setErrorMessage('Missing authorization code or state parameter.')
      notifyParent('error', 'Missing parameters')
      return
    }

    // Extract platform from state (format: platform:random-state)
    const platform = state.split(':')[0]
    if (!platform) {
      setStatus('error')
      setErrorMessage('Invalid state parameter.')
      notifyParent('error', 'Invalid state')
      return
    }

    try {
      const headers = await getDefaultHeaders()
      const url = `${API_ENDPOINTS.social.oauthCallback(platform)}?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`
      const res = await fetch(url, { headers })

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as ErrorBody
        throw new Error(errData?.detail || errData?.error || `HTTP ${res.status}`)
      }

      setStatus('success')
      notifyParent('success')

      // Auto-close after a brief delay
      setTimeout(() => {
        window.close()
      }, 1500)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OAuth callback failed.'
      setStatus('error')
      setErrorMessage(msg)
      notifyParent('error', msg)
    }
  }

  useEffect(() => {
    handleCallback()
    // OAuth callback runs exactly once on mount; deps intentionally empty.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <main id="main-content" tabIndex={-1} className="board flex min-h-screen items-center p-6">
      <div role="status" className="sheet mx-auto w-full max-w-sm p-6">
        {status === 'processing' && <h1 className="text-card-title">Connecting your account…</h1>}
        {status === 'success' && (
          <>
            <h1 className="text-card-title">Account connected</h1>
            <p className="mt-2 text-muted-foreground">This window closes by itself.</p>
          </>
        )}
        {status === 'error' && (
          <>
            <h1 className="text-card-title">That account didn’t connect</h1>
            <p className="mt-2 text-destructive">{errorMessage}</p>
            <button
              type="button"
              onClick={() => window.close()}
              className="cta-secondary mt-5 h-11 rounded-xs px-5"
            >
              Close
            </button>
          </>
        )}
      </div>
    </main>
  )
}
