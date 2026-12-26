import { describe, expect, it } from 'vitest'

import { clerkLocalization } from '../../lib/clerk-appearance'

/**
 * Clerk fills {{applicationName}} with the dashboard's app name, the lowercase
 * slug "blog-ai", so its later sign-in and sign-up steps read "to continue to
 * blog-ai". Every key in @clerk/localizations en-US (4.30.0) under signIn or
 * signUp whose default names the app. The start titles stay blank because the
 * page carries its own h1 (see clerk-start-heading.test.tsx); the start step's
 * "Sign in to {{applicationName}} with {{provider}}" only appears for a
 * WhatsApp-style phone-code provider, which this app does not enable.
 */
const APP_NAME_KEYS = [
  'signIn.alternativePhoneCodeProvider.subtitle',
  'signIn.emailCode.subtitle',
  'signIn.emailCodeMfa.subtitle',
  'signIn.emailLink.subtitle',
  'signIn.emailLinkMfa.subtitle',
  'signIn.phoneCode.subtitle',
  'signIn.ssoBypass.code.subtitle',
  'signUp.emailLink.subtitle',
]

function lookup(path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (node, key) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined),
      clerkLocalization
    )
}

function strings(node: unknown): string[] {
  if (typeof node === 'string') return [node]
  if (node && typeof node === 'object') return Object.values(node).flatMap(strings)
  return []
}

describe('Clerk localization names the product', () => {
  it.each(APP_NAME_KEYS)('%s says Blog AI', (path) => {
    expect(lookup(path)).toEqual(expect.stringContaining('Blog AI'))
  })

  it('leaves no string for Clerk to fill with the app slug', () => {
    for (const value of strings(clerkLocalization)) {
      expect(value).not.toContain('{{applicationName}}')
      expect(value).not.toMatch(/blog-ai/)
    }
  })
})
