import type { Metadata } from 'next'
import Link from 'next/link'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { SignIn } from '../../lib/clerk-ui'
import { clerkAppearance } from '../../lib/clerk-appearance'

// Back-compat route: the app previously used /auth for Supabase email/password.
// Keep /auth as a Clerk Sign In page.
export const metadata: Metadata = {
  title: 'Authentication',
  description: 'Sign in to Blog AI and access your content generation workspace.',
}

export default function AuthPage() {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY

  if (!publishableKey) {
    return (
      <AppShell
        board
        className="pt-8 pb-20"
        top={
          <PageTop
            plain
            title="No sign-in required"
            lead="This deployment runs without accounts, so the whole workspace is open."
          />
        }
      >
        <Link href="/generate" className="cta-primary h-12 rounded-xs px-7 text-base">
          Open the workspace
        </Link>
        <p className="mt-10 max-w-xl text-sm">
          To require accounts, set <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{' '}
          <code>CLERK_SECRET_KEY</code>.
        </p>
      </AppShell>
    )
  }

  return (
    <AppShell
      board
      width="max-w-md"
      className="pt-8 pb-20"
      top={
        <PageTop
          plain
          width="max-w-md"
          title="Sign in"
          lead="Pick up where your last draft left off."
        />
      }
    >
      <div className="sheet p-6">
        <SignIn routing="path" path="/auth" signUpUrl="/sign-up" appearance={clerkAppearance} />
      </div>
    </AppShell>
  )
}
