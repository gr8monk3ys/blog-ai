import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import { ThemeProvider } from '../../hooks/useTheme'
import PricingPage from '../../app/pricing/PricingPageClient'
import { API_ENDPOINTS } from '../../lib/api'

/**
 * The visitor's current tier comes from an endpoint that needs a Clerk
 * session token. Asking for it before Clerk has loaded, or while signed out,
 * is a guaranteed 401 in the console, and for a signed-in visitor it also
 * meant the "Current Plan" marker never appeared.
 */
const auth = { configured: true, isLoaded: false, isSignedIn: false, unavailable: false }

vi.mock('../../lib/clerk-ui', () => ({
  isClerkConfigured: () => auth.configured,
  useAuth: () => ({ isLoaded: auth.isLoaded, isSignedIn: auth.isSignedIn, userId: null }),
  useClerkUnavailable: () => auth.unavailable,
  SignedIn: () => null,
  SignedOut: () => null,
  UserButton: () => null,
}))

const fetchMock = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }))
const tierRequests = () =>
  fetchMock.mock.calls.filter(([url]) => String(url) === API_ENDPOINTS.usage.stats).length

const renderPricing = () => render(<PricingPage initialTiers={[]} />, { wrapper: ThemeProvider })

beforeEach(() => {
  Object.assign(auth, { configured: true, isLoaded: false, isSignedIn: false, unavailable: false })
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('PricingPage current tier', () => {
  it('waits for Clerk before asking', async () => {
    renderPricing()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(tierRequests()).toBe(0)
  })

  it('does not ask for a signed-out visitor', async () => {
    auth.isLoaded = true
    renderPricing()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(tierRequests()).toBe(0)
  })

  it('asks once a session is loaded', async () => {
    const { rerender } = renderPricing()
    Object.assign(auth, { isLoaded: true, isSignedIn: true })
    rerender(<PricingPage initialTiers={[]} />)
    await waitFor(() => expect(tierRequests()).toBe(1))
  })

  it('asks without a session when Clerk is not configured', async () => {
    Object.assign(auth, { configured: false, isLoaded: true })
    renderPricing()
    await waitFor(() => expect(tierRequests()).toBe(1))
  })
})

/**
 * Without Stripe price ids the API still lists the paid plans, just without
 * `stripe_price_id_*`. The card must say checkout is unavailable instead of
 * offering a button that can only fail.
 */
describe('PricingPage checkout availability', () => {
  const starter = {
    id: 'starter' as const,
    name: 'Starter',
    price_monthly: 19,
    price_yearly: 190,
    features: ['50 generations per month'],
  }

  const servePricing = (tiers: unknown[]) =>
    fetchMock.mockImplementation(async (url: unknown) =>
      String(url) === API_ENDPOINTS.payments.pricing
        ? new Response(JSON.stringify({ success: true, tiers }), { status: 200 })
        : new Response(JSON.stringify({}), { status: 200 })
    )

  const starterCard = () =>
    screen.getByRole('heading', { level: 2, name: 'Starter' }).closest('div.flex-col') as HTMLElement

  beforeEach(() => {
    Object.assign(auth, { configured: false, isLoaded: true })
  })

  afterEach(() => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({}), { status: 200 }))
  })

  it('shows checkout unavailable when the plan has no Stripe price', async () => {
    servePricing([starter])
    render(<PricingPage initialTiers={[starter]} />, { wrapper: ThemeProvider })

    const button = await within(starterCard()).findByRole('button', { name: 'Checkout unavailable' })
    expect(button).toBeDisabled()
    expect(within(starterCard()).getByText(/online checkout is not set up for this plan yet/i)).toBeInTheDocument()
  })

  it('offers checkout when the plan has a Stripe price', async () => {
    servePricing([{ ...starter, stripe_price_id_monthly: 'price_m', stripe_price_id_yearly: 'price_y' }])
    render(<PricingPage initialTiers={[starter]} />, { wrapper: ThemeProvider })

    const button = await within(starterCard()).findByRole('button', { name: 'Choose Starter' })
    expect(button).toBeEnabled()
    expect(within(starterCard()).queryByText(/checkout unavailable/i)).toBeNull()
  })
})

describe('PricingPage comparison table', () => {
  const tier = (features: string[]) => ({
    id: 'starter' as const,
    name: 'Starter',
    price_monthly: 19,
    price_yearly: 190,
    features,
  })

  it('leaves out research mode when no plan lists it', () => {
    render(<PricingPage initialTiers={[tier(['Priority support'])]} />, { wrapper: ThemeProvider })
    expect(screen.queryByRole('rowheader', { name: 'Research mode' })).toBeNull()
  })

  it('compares research mode when a plan lists it', () => {
    render(<PricingPage initialTiers={[tier(['Research mode'])]} />, { wrapper: ThemeProvider })
    expect(screen.getByRole('rowheader', { name: 'Research mode' })).toBeInTheDocument()
  })
})

describe('PricingPage final call to action', () => {
  it('sends "Start Creating for Free" to sign-up, not back to the home page', () => {
    renderPricing()
    expect(screen.getByRole('link', { name: 'Start Creating for Free' })).toHaveAttribute(
      'href',
      '/sign-up'
    )
  })
})

/**
 * A signed-out visitor's plan button needs nothing from Clerk or Stripe: it
 * goes to sign-up. It used to be a disabled "Loading…" until Clerk loaded (5-8
 * seconds in production), and then sent buyers to sign-in with only
 * /pricing to come back to, losing the plan they had picked.
 */
describe('PricingPage plan buttons for a signed-out visitor', () => {
  const pro = {
    id: 'pro' as const,
    name: 'Pro',
    price_monthly: 49,
    price_yearly: 490,
    features: ['200 generations per month'],
  }
  const free = { ...pro, id: 'free' as const, name: 'Free', price_monthly: 0, price_yearly: 0 }

  const renderSignedOut = () =>
    render(<PricingPage initialTiers={[free, pro]} />, { wrapper: ThemeProvider })

  it('offers working links before Clerk or the pricing fetch has answered', () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}))
    renderSignedOut()

    expect(screen.queryByText('Loading…')).toBeNull()
    expect(screen.getByRole('link', { name: 'Choose Pro' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start Free' })).toHaveAttribute('href', '/sign-up')
  })

  it('sends a buyer to sign-up and back to checkout for the plan and cycle they picked', async () => {
    auth.isLoaded = true
    renderSignedOut()

    const choosePro = screen.getByRole('link', { name: 'Choose Pro' })
    expect(choosePro).toHaveAttribute(
      'href',
      `/sign-up?redirect_url=${encodeURIComponent('/pricing?plan=pro&billing=monthly')}`
    )

    screen.getByRole('button', { name: /yearly/i }).click()
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Choose Pro' })).toHaveAttribute(
        'href',
        `/sign-up?redirect_url=${encodeURIComponent('/pricing?plan=pro&billing=yearly')}`
      )
    )
  })
})

describe('PricingPage after sign-up', () => {
  const pro = {
    id: 'pro' as const,
    name: 'Pro',
    price_monthly: 49,
    price_yearly: 490,
    features: ['200 generations per month'],
    stripe_price_id_monthly: 'price_pro_m',
    stripe_price_id_yearly: 'price_pro_y',
  }
  const checkoutBodies = () =>
    fetchMock.mock.calls
      .filter(([url]) => String(url) === API_ENDPOINTS.payments.checkout)
      .map(([, init]) => JSON.parse(String((init as RequestInit).body)) as { price_id: string })

  beforeEach(() => {
    window.history.pushState({}, '', '/pricing?plan=pro&billing=yearly')
    fetchMock.mockImplementation(async (url: unknown) =>
      String(url) === API_ENDPOINTS.payments.pricing
        ? new Response(JSON.stringify({ success: true, tiers: [pro] }), { status: 200 })
        : String(url) === API_ENDPOINTS.usage.stats
          ? new Response(JSON.stringify({ tier: 'free' }), { status: 200 })
          : new Response(JSON.stringify({}), { status: 500 })
    )
  })

  afterEach(() => {
    window.history.pushState({}, '', '/')
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({}), { status: 200 }))
  })

  it('resumes checkout for the plan and cycle chosen before signing up', async () => {
    Object.assign(auth, { isLoaded: true, isSignedIn: true })
    render(<PricingPage initialTiers={[pro]} />, { wrapper: ThemeProvider })

    await waitFor(() => expect(checkoutBodies()).toEqual([{ price_id: 'price_pro_y' }].map((b) => expect.objectContaining(b))))
    expect(screen.getByRole('button', { name: /yearly/i })).toHaveAttribute('aria-pressed', 'true')
  })

  it('does not start a checkout while the visitor is still signed out', async () => {
    Object.assign(auth, { isLoaded: true, isSignedIn: false })
    render(<PricingPage initialTiers={[pro]} />, { wrapper: ThemeProvider })

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(checkoutBodies()).toEqual([])
  })
})
