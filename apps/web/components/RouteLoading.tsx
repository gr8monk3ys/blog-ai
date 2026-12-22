'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { buttonVariants } from './ui/Button'

const HELP_TIMEOUT_MS = 8000

// The loading state of the signed-in routes (each one's loading.tsx): one line,
// and after eight seconds an honest "still loading" note with a way out.
export default function RouteLoading() {
  const [showHelp, setShowHelp] = useState(false)

  useEffect(() => {
    const timeout = window.setTimeout(() => setShowHelp(true), HELP_TIMEOUT_MS)
    return () => window.clearTimeout(timeout)
  }, [])

  return (
    <div className="board flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-md">
        <p className="text-section-title" role="status">
          Loading your workspace…
        </p>

        {showHelp ? (
          <div className="mt-8">
            <h2 className="text-card-title">Still loading?</h2>
            <p className="mt-2">
              Reload the page, or go to the tool directory while this one starts.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className={buttonVariants()}
              >
                Retry
              </button>
              <Link
                href="/tool-directory"
                className="label-link"
              >
                Open Tool Directory
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
