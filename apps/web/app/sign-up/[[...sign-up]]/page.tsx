import type { Metadata } from 'next'
import AppShell from '../../../components/AppShell'
import { PageTop } from '../../../components/PageTop'
import { SignUp } from '../../../lib/clerk-ui'
import { clerkAppearance } from '../../../lib/clerk-appearance'

export const metadata: Metadata = {
  title: 'Sign Up',
  description: 'Create your Blog AI account and start generating content with AI-powered workflows.',
}

export default function SignUpPage() {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY

  return (
    <AppShell
      board
      width="max-w-md"
      className="pt-8 pb-20"
      top={<PageTop plain width="max-w-md" title="Start your first draft" lead="Free to start. No credit card required." />}
    >
      <div className="sheet p-6">
        {publishableKey ? (
          <SignUp
            routing="path"
            path="/sign-up"
            signInUrl="/sign-in"
            appearance={clerkAppearance}
          />
        ) : (
          <p className="break-words">
            Clerk is not configured. Set <code>NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{' '}
            <code>CLERK_SECRET_KEY</code> to enable sign-up.
          </p>
        )}
      </div>
    </AppShell>
  )
}
