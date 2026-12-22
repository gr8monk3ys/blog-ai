'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { getSentry } from '../lib/sentry-client'
import { Button } from '../components/ui/Button'

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'support@lscaturchio.xyz'

/**
 * Error Boundary Component
 *
 * Handles errors that occur within the app layout and reports them to Sentry.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  // Report error to Sentry on mount
  useEffect(() => {
    void getSentry()
      .then((Sentry) => {
        Sentry.captureException(error, {
          tags: {
            errorBoundary: 'app',
          },
          extra: {
            digest: error.digest,
          },
        })
      })
      .catch(() => {
        // Reporting is best-effort; the error UI is already shown.
      })
  }, [error])

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="board flex min-h-screen flex-col justify-center"
      role="main"
      aria-labelledby="error-title"
    >
      <div className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
        <h1 id="error-title" className="text-page-title">
          Something Went Wrong
        </h1>

        <p className="mt-4 max-w-xl text-lg">
          This page stopped working. The error has been reported. Try again, and if it keeps
          happening, write to us.
        </p>

        {error.digest && (
          <p className="mt-6 text-muted-foreground" aria-label="Error reference ID">
            Error ID: {error.digest}
          </p>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-5">
          <Button type="button" size="lg" onClick={() => reset()}>
            Try Again
          </Button>
          <Link
            href="/"
            className="label-link"
          >
            Return Home
          </Link>
        </div>

        <p className="mt-12">
          Need help?{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="underline underline-offset-4">
            Contact Support
          </a>
        </p>
      </div>
    </main>
  )
}
