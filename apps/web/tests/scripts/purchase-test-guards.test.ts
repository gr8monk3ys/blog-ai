/**
 * scripts/purchase-test.sh runs a real checkout against Stripe and Clerk. These
 * guards are what keep it in test mode: a live key, or a server that isn't on
 * this machine, must stop the run before anything is created or charged.
 */
import { describe, expect, it } from 'vitest'

import {
  assertLocalUrl,
  assertTestKey,
  clerkIssuer,
} from '../../e2e/purchase/guards'

describe('assertTestKey', () => {
  it('accepts a test-mode secret key', () => {
    expect(assertTestKey('STRIPE_TEST_SECRET_KEY', 'sk_test_abc', ['sk_test_'])).toBe('sk_test_abc')
  })

  it.each([
    ['a live key', 'sk_live_abc'],
    ['a restricted live key', 'rk_live_abc'],
    ['nothing', ''],
    ['a test key with a stray space', ' sk_test_abc'],
  ])('refuses %s and names the variable', (_label, value) => {
    expect(() => assertTestKey('STRIPE_TEST_SECRET_KEY', value, ['sk_test_'])).toThrow(
      /STRIPE_TEST_SECRET_KEY.*sk_test_/,
    )
  })

  it('never echoes the key it refused', () => {
    expect(() => assertTestKey('CLERK_SECRET_KEY', 'sk_live_supersecret', ['sk_test_'])).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('supersecret') }),
    )
  })
})

describe('clerkIssuer', () => {
  it('reads the Frontend API host out of a development publishable key', () => {
    // The blog-ai development instance's key, committed in .github/workflows/ci.yml.
    expect(clerkIssuer('pk_test_d29ya2luZy1vcG9zc3VtLTM1MzEuY2xlcmsuYWNjb3VudHMuZGV2JA')).toBe(
      'https://working-opossum-3531.clerk.accounts.dev',
    )
  })

  it('refuses a production publishable key', () => {
    expect(() => clerkIssuer('pk_live_Y2xlcmsudml2YW5jZWRhdGEuY29tJA')).toThrow(/pk_test_/)
  })

  it('refuses a key that does not decode to a host', () => {
    expect(() => clerkIssuer('pk_test_bm90IGEgaG9zdA')).toThrow(/publishable key/)
  })
})

describe('assertLocalUrl', () => {
  it.each(['http://127.0.0.1:3100', 'http://localhost:3100/pricing'])('accepts %s', (url) => {
    expect(assertLocalUrl('PURCHASE_BASE_URL', url)).toBe(url)
  })

  it.each(['https://blog-ai.vivancedata.com', 'http://localhost.evil.com', 'not a url'])(
    'refuses %s',
    (url) => {
      expect(() => assertLocalUrl('PURCHASE_BASE_URL', url)).toThrow(/PURCHASE_BASE_URL/)
    },
  )
})
