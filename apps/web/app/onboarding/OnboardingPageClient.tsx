'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Wordmark } from '../../components/brand/Wordmark'
import OnboardingWizard from '../../components/onboarding/OnboardingWizard'

/* -------------------------------------------------------------------------- */
/*  Clerk user helper                                                          */
/* -------------------------------------------------------------------------- */

interface ClerkGlobal {
  user?: { firstName?: string; lastName?: string }
  loaded?: boolean
}

function getClerkGlobal(): ClerkGlobal | undefined {
  if (typeof window === 'undefined') return undefined
  return (window as unknown as Record<string, unknown>).Clerk as
    | ClerkGlobal
    | undefined
}

function formatClerkName(clerk: ClerkGlobal | undefined): string {
  if (!clerk?.user) return ''
  const first = clerk.user.firstName || ''
  const last = clerk.user.lastName || ''
  return first ? `${first}${last ? ` ${last}` : ''}` : ''
}

/**
 * Safely read the Clerk user name without calling hooks that depend on
 * ClerkProvider being in the tree. Falls back to an empty string when
 * Clerk is not configured or the user has not signed in.
 */
function useClerkUserName(): { name: string; isLoaded: boolean } {
  const [result, setResult] = useState({ name: '', isLoaded: false })
  const applyClerkResult = (name: string, isLoaded: boolean) => {
    setResult({ name, isLoaded })
  }

  useEffect(() => {
    const clerkConfigured = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
    let resolved = false

    if (!clerkConfigured) {
      resolved = true
      applyClerkResult('', true)
      return
    }

    // Clerk injects a global `window.Clerk` singleton. If it is already
    // loaded we can read the user immediately; otherwise we poll briefly.
    const existing = getClerkGlobal()
    if (existing?.loaded) {
      resolved = true
      applyClerkResult(formatClerkName(existing), true)
      return
    }

    const interval = setInterval(() => {
      const c = getClerkGlobal()
      if (c?.loaded) {
        clearInterval(interval)
        resolved = true
        applyClerkResult(formatClerkName(c), true)
      }
    }, 200)

    // Give up after 3 seconds so we never block onboarding.
    const timeout = setTimeout(() => {
      clearInterval(interval)
      if (!resolved) {
        applyClerkResult('', true)
      }
    }, 3000)

    return () => {
      clearInterval(interval)
      clearTimeout(timeout)
    }
  }, [])

  return result
}

/* -------------------------------------------------------------------------- */
/*  Page component                                                             */
/* -------------------------------------------------------------------------- */

/**
 * `/onboarding` -- Multi-step first-time user setup page.
 *
 * No site header or footer, so the setup is the only thing on the page, but
 * there is always a way out: home on the wordmark, and straight to the editor.
 */
export default function OnboardingPageClient() {
  const { name: userName, isLoaded } = useClerkUserName()

  return (
    <main id="main-content" tabIndex={-1} className="board min-h-screen px-4 pt-6 pb-16 sm:px-6">
      <div className="mx-auto mb-8 flex max-w-2xl items-center justify-between gap-4 sm:mb-14">
        <Link href="/" className="py-2">
          <Wordmark />
        </Link>
        <Link href="/generate" className="label-link text-sm">
          Set up later
        </Link>
      </div>

      {isLoaded ? (
        <OnboardingWizard initialName={userName} />
      ) : (
        <div role="status" className="sheet mx-auto h-96 max-w-2xl animate-pulse">
          <span className="sr-only">Loading</span>
        </div>
      )}
    </main>
  )
}
