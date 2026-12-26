/**
 * What keeps the purchase test in test mode. Each check throws before anything
 * is created or charged, and none of them repeats the value it refused.
 */

/** The key, if it starts with one of the test-mode prefixes; otherwise throws. */
export function assertTestKey(name: string, value: string | undefined, prefixes: string[]): string {
  if (!value || !prefixes.some((prefix) => value.startsWith(prefix))) {
    throw new Error(
      `${name} must be a test-mode key (starting ${prefixes.join(' or ')}). ` +
        'Refusing to run against live Stripe or Clerk.',
    )
  }
  return value
}

/**
 * The issuer of a Clerk development instance's session tokens, read from its
 * publishable key: `pk_test_` + base64("<frontend api host>$").
 */
export function clerkIssuer(publishableKey: string): string {
  assertTestKey('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', publishableKey, ['pk_test_'])
  const decoded = Buffer.from(publishableKey.slice('pk_test_'.length), 'base64').toString('utf8')
  const host = decoded.endsWith('$') ? decoded.slice(0, -1) : ''
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) {
    throw new Error('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is not a Clerk publishable key.')
  }
  return `https://${host}`
}

/** The URL, if it points at this machine; the test drives only local servers. */
export function assertLocalUrl(name: string, value: string | undefined): string {
  let host = ''
  try {
    host = new URL(value ?? '').hostname
  } catch {
    // falls through to the refusal below
  }
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error(`${name} must be a local http://127.0.0.1 or http://localhost URL.`)
  }
  return value as string
}
