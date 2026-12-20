import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import * as clerkNext from '@clerk/nextjs'

import { ClerkProvider } from '../../lib/clerk-ui'
import { clerkAppearance, clerkLocalization } from '../../lib/clerk-appearance'

/**
 * /sign-in and /sign-up carry their own h1 ("Welcome back.", "Start your first
 * draft."). Clerk's first step added a second title under it, "Sign in to
 * blog-ai" with the dashboard's lowercase app slug. The start step's title and
 * subtitle are blanked through localization and an empty title takes no space;
 * later steps ("Check your email", ...) keep Clerk's own heading.
 */
describe('Clerk start-step heading', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('blanks only the start-step title and subtitle of sign-in and sign-up', () => {
    expect(clerkLocalization.signIn.start).toEqual({
      title: '',
      subtitle: '',
      titleCombined: '',
      subtitleCombined: '',
    })
    expect(clerkLocalization.signUp.start).toEqual({ title: '', subtitle: '' })
  })

  it('hides an empty card title', () => {
    expect(clerkAppearance.elements.headerTitle).toMatchObject({ '&:empty': { display: 'none' } })
  })

  it('hands the localization to Clerk', () => {
    vi.stubEnv('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'pk_test_mock')
    const provider = vi.spyOn(clerkNext, 'ClerkProvider')

    render(
      <ClerkProvider publishableKey="pk_test_mock">
        <div />
      </ClerkProvider>
    )

    expect(provider).toHaveBeenCalled()
    expect(provider.mock.calls[0]?.[0]).toMatchObject({ localization: clerkLocalization })
  })
})
