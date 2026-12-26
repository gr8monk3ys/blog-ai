/**
 * The few Stripe calls the purchase test makes, over plain fetch so the web
 * app needs no Stripe SDK. Every call checks the key is a test-mode one first.
 */
import { assertTestKey } from './guards'

type Params = Record<string, string | number | boolean | string[] | Record<string, string | number>>

export interface StripePrice {
  id: string
  livemode: boolean
  unit_amount: number | null
  currency: string
  recurring: { interval: string } | null
}

/** The plans the app sells online, as the API's STRIPE_PRICE_ID_* expect them. */
export const TEST_PRICES = [
  { env: 'STRIPE_PRICE_ID_STARTER', lookupKey: 'blog_ai_starter_monthly', name: 'Blog AI Starter (test)', cents: 1900 },
  { env: 'STRIPE_PRICE_ID_PRO', lookupKey: 'blog_ai_pro_monthly', name: 'Blog AI Pro (test)', cents: 4900 },
] as const

function form(params: Params): string {
  const body = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach((item) => body.append(`${key}[]`, item))
    else if (typeof value === 'object') {
      for (const [inner, innerValue] of Object.entries(value)) body.append(`${key}[${inner}]`, String(innerValue))
    } else body.append(key, String(value))
  }
  return body.toString()
}

export async function stripe<T>(method: 'GET' | 'POST' | 'DELETE', path: string, params: Params = {}): Promise<T> {
  const key = assertTestKey('STRIPE_TEST_SECRET_KEY', process.env.STRIPE_TEST_SECRET_KEY, ['sk_test_'])
  const query = form(params)
  const url = `https://api.stripe.com/v1${path}${method === 'GET' && query ? `?${query}` : ''}`
  const response = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: method === 'GET' ? undefined : query,
  })
  const body = (await response.json()) as T & { error?: { message?: string } }
  if (!response.ok) throw new Error(`Stripe ${method} ${path}: ${body.error?.message ?? response.status}`)
  return body
}

/** The monthly test price for a plan, created once and found by lookup key after that. */
export async function ensurePrice(plan: (typeof TEST_PRICES)[number]): Promise<string> {
  const found = await stripe<{ data: StripePrice[] }>('GET', '/prices', {
    lookup_keys: [plan.lookupKey],
    active: true,
    limit: 1,
  })
  const price =
    found.data[0] ??
    (await stripe<StripePrice>('POST', '/prices', {
      lookup_key: plan.lookupKey,
      currency: 'usd',
      unit_amount: plan.cents,
      recurring: { interval: 'month' },
      product_data: { name: plan.name },
    }))
  if (price.livemode) throw new Error(`${plan.lookupKey} is a live price. Refusing to use it.`)
  if (price.unit_amount !== plan.cents || price.currency !== 'usd' || price.recurring?.interval !== 'month') {
    throw new Error(`${plan.lookupKey} is not $${plan.cents / 100} a month; fix or archive it in the Stripe test dashboard.`)
  }
  return price.id
}

/** Whether test mode has a saved customer portal, which portal sessions need. */
export async function hasDefaultPortal(): Promise<boolean> {
  const found = await stripe<{ data: unknown[] }>('GET', '/billing_portal/configurations', {
    is_default: true,
    active: true,
    limit: 1,
  })
  return found.data.length > 0
}
