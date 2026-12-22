'use client'

import Link from 'next/link'
import { useAuth } from '../lib/clerk-ui'

interface RequireAuthProps {
  /** Content to render when the user is authenticated. */
  children: React.ReactNode
  /**
   * Where to redirect unauthenticated users.
   * Defaults to `/sign-in`.
   */
  redirectTo?: string
  /**
   * Optional loading indicator shown while Clerk is still loading.
   * When omitted one line of text is rendered.
   */
  fallback?: React.ReactNode
}

/**
 * Client-side auth gate that redirects unauthenticated visitors to the
 * sign-in page. Use this as a defense-in-depth wrapper inside pages that
 * are already protected by middleware -- it handles the edge case where
 * middleware is bypassed or not yet applied (e.g. client-side navigations
 * that skip the middleware layer).
 *
 * Usage:
 * ```tsx
 * <RequireAuth>
 *   <MyProtectedContent />
 * </RequireAuth>
 * ```
 */
export default function RequireAuth({
  children,
  redirectTo = '/sign-in',
  fallback,
}: RequireAuthProps): React.ReactElement | null {
  const { isLoaded, isSignedIn } = useAuth()

  // Clerk is still initializing -- show a loading state.
  if (!isLoaded) {
    if (fallback) {
      return <>{fallback}</>
    }

    return (
      <main id="main-content" tabIndex={-1} className="board flex min-h-screen items-center justify-center px-6">
        <p role="status" className="text-card-title">
          Opening your workspace…
        </p>
      </main>
    )
  }

  // User is not signed in.
  if (!isSignedIn) {
    return (
      <main id="main-content" tabIndex={-1} className="board flex min-h-screen items-center justify-center px-6">
        <div className="w-full max-w-md">
          <h1 className="text-section-title">You need to sign in to view this page.</h1>
          <Link href={redirectTo} className="cta-primary mt-6 h-12 rounded-xs px-6">
            Sign In
          </Link>
        </div>
      </main>
    )
  }

  return <>{children}</>
}
