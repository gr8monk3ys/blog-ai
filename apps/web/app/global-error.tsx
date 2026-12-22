'use client'

import { useEffect } from 'react'
import { getSentry } from '../lib/sentry-client'
import Link from 'next/link'

/**
 * Global Error Boundary
 *
 * Handles errors that occur outside of the normal app layout, including
 * errors in the root layout itself. It renders a completely self-contained
 * document without relying on any shared layout or stylesheet, so the board's
 * light tokens (DESIGN.md) are written out here by hand.
 *
 * Note: This component must define its own <html> and <body> tags as it
 * replaces the entire document when triggered.
 */
export default function GlobalError({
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
            errorBoundary: 'global',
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

  // Inline styles: Tailwind and globals.css are not available in global error.
  const styles = {
    body: {
      margin: 0,
      padding: '1.5rem',
      boxSizing: 'border-box',
      fontFamily: "'Schibsted Grotesk', ui-sans-serif, system-ui, sans-serif",
      backgroundColor: '#d1ebf5',
      backgroundImage:
        'linear-gradient(#acdaec 1px, transparent 1px), linear-gradient(90deg, #acdaec 1px, transparent 1px)',
      backgroundSize: '24px 24px',
      color: '#101419',
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      lineHeight: 1.6,
    } as const,
    container: { maxWidth: '42rem', width: '100%' },
    title: {
      fontSize: 'clamp(2rem, 4.4vw, 3.5rem)',
      fontWeight: 800,
      lineHeight: 1.02,
      letterSpacing: '-0.035em',
      margin: 0,
    },
    message: { fontSize: '1.125rem', margin: '1rem 0 0', maxWidth: '36rem' },
    errorId: { margin: '1.5rem 0 0', wordBreak: 'break-all' as const },
    actions: {
      display: 'flex',
      flexWrap: 'wrap' as const,
      alignItems: 'center',
      gap: '1.25rem',
      marginTop: '2rem',
    },
    btnPrimary: {
      height: '3rem',
      padding: '0 2rem',
      borderRadius: '3px',
      fontSize: '1rem',
      fontWeight: 650,
      fontFamily: 'inherit',
      cursor: 'pointer',
      background: '#101419',
      color: '#ffffff',
      border: 0,
    },
    link: { color: '#101419', fontWeight: 600, textUnderlineOffset: '4px' },
  }

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Application Error - Blog AI</title>
      </head>
      <body style={styles.body}>
        <main style={styles.container} role="main" aria-labelledby="error-title">
          <h1 id="error-title" style={styles.title}>
            Something Went Wrong
          </h1>

          <p style={styles.message}>
            The page stopped working. The error has been reported. Try again, or go back to the
            home page.
          </p>

          {error.digest && (
            <p style={styles.errorId} aria-label="Error reference ID">
              Error ID: {error.digest}
            </p>
          )}

          <div style={styles.actions}>
            <button onClick={() => reset()} style={styles.btnPrimary} type="button">
              Try Again
            </button>
            <Link href="/" style={styles.link}>
              Return Home
            </Link>
          </div>
        </main>
      </body>
    </html>
  )
}
