import type { Metadata } from 'next'
import AppShell from '../../../components/AppShell'
import { PageTop } from '../../../components/PageTop'
import { SignIn } from '../../../lib/clerk-ui'
import { clerkAppearance } from '../../../lib/clerk-appearance'

export const metadata: Metadata = {
  title: 'Sign In',
  description: 'Sign in to your Blog AI account to access content generation tools and workspace data.',
}

export default function SignInPage() {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY

  return (
    <AppShell
      board
      width="max-w-md"
      className="pt-8 pb-20"
      top={<PageTop plain width="max-w-md" title="Sign in" lead="Pick up where your last draft left off." />}
    >
      <div className="sheet p-6">
        {publishableKey ? (
          <SignIn
            routing="path"
            path="/sign-in"
            signUpUrl="/sign-up"
            appearance={clerkAppearance}
          />
        ) : (
          <p className="break-words">
            Clerk is not configured. Set <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{' '}
            <code>CLERK_SECRET_KEY</code> to enable sign-in.
          </p>
        )}
      </div>
    </AppShell>
  )
}
