'use client'

import { useState, useEffect, useEffectEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { buttonVariants } from '../../components/ui/Button'
import { isClerkConfigured, useAuth, useClerkUnavailable } from '../../lib/clerk-ui'
import { UsageTier } from '../../types/usage'
import { API_ENDPOINTS, getDefaultHeaders } from '../../lib/api'
import { RESEARCH_MODE_FEATURE, normalizePricingTiers, type PublicPricingTier } from './tiers'
import { PRICING_FAQ } from './faq'
import {
  readCheckoutIntent,
  signUpPathFor,
  type BillingCycle,
  type CheckoutIntent,
} from './checkout-intent'
import { formatNumber } from '@/lib/format'

interface BillingErrorBody {
  detail?: { error?: string }
  error?: string
  error_code?: string
}

// The API refuses a second checkout for someone already subscribed: a plan
// change happens in the Stripe billing portal, not as another subscription.
const ALREADY_SUBSCRIBED = 'ALREADY_SUBSCRIBED'

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'support@lscaturchio.xyz'

const TIER_POSITIONING: Record<Exclude<UsageTier, 'business'>, {
  valueProp: string
  cta: string
}> = {
  free: {
    valueProp: 'For trying the core workflow before you pay for anything.',
    cta: 'Start Free',
  },
  starter: {
    valueProp: 'For one person publishing regularly who needs more drafts and exports.',
    cta: 'Choose Starter',
  },
  pro: {
    valueProp: 'For a small team that needs every draft on voice, and batches of them.',
    cta: 'Choose Pro',
  },
}

/** "200 generations a month, up to 50 a day", from whichever fields the API sent. */
function limitsLabel(tier: PublicPricingTier): string {
  const monthly = tier.monthly_limit ?? tier.generations_per_month
  const month =
    typeof monthly !== 'number'
      ? 'Generations'
      : monthly === -1
        ? 'Unlimited generations'
        : `${formatNumber(monthly)} generations a month`
  return typeof tier.daily_limit === 'number' && tier.daily_limit !== -1
    ? `${month}, up to ${formatNumber(tier.daily_limit)} a day`
    : month
}

const COMPARISON_ROWS: Array<{ name: string } & Record<Exclude<UsageTier, 'business'>, boolean>> = [
  { name: 'Blog generation', free: true, starter: true, pro: true },
  { name: 'Book generation', free: false, starter: true, pro: true },
  { name: 'Export formats', free: false, starter: true, pro: true },
  { name: RESEARCH_MODE_FEATURE, free: false, starter: true, pro: true },
  { name: 'Bulk generation', free: false, starter: false, pro: true },
  { name: 'Brand voice training', free: false, starter: false, pro: true },
  { name: 'Priority support', free: false, starter: true, pro: true },
]


interface PricingPageClientProps {
  /**
   * Plans resolved on the server (see ./tiers). They are rendered in the
   * document, so the ledger never grows after hydration.
   */
  initialTiers: PublicPricingTier[]
}

// The plans side by side, then every limit in one table, then the questions.
export default function PricingPage({ initialTiers }: PricingPageClientProps) {
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly')
  const [currentTier, setCurrentTier] = useState<UsageTier | null>(null)
  const [tiers, setTiers] = useState<PublicPricingTier[]>(initialTiers)
  const [loading, setLoading] = useState(true)
  // Stripe price ids arrive with the client fetch; until then checkout state is unknown.
  const [pricingLoaded, setPricingLoaded] = useState(false)
  const [upgrading, setUpgrading] = useState<UsageTier | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  // The plan picked before signing up (?plan=&billing=, see signUpPathFor),
  // resumed once the session, the current tier and the price ids are known.
  const [pendingIntent, setPendingIntent] = useState<CheckoutIntent | null>(null)

  const router = useRouter()
  const { isLoaded, isSignedIn } = useAuth()
  const clerkUnavailable = useClerkUnavailable()
  const authSettled = isLoaded || clerkUnavailable
  // With Clerk configured, anyone not yet known to be signed in gets a plain
  // link to sign-up: it needs neither Clerk nor the Stripe price ids, so it
  // works from the first paint. A signed-in visitor who clicks it before Clerk
  // loads is sent straight back by Clerk to the same plan's checkout.
  const offerSignUp = isClerkConfigured() && !(isLoaded && isSignedIn)

  const fetchPricing = async () => {
    try {
      const response = await fetch(API_ENDPOINTS.payments.pricing, {
        headers: await getDefaultHeaders(),
      })

      if (!response.ok) {
        throw new Error('Failed to load pricing')
      }

      const data = (await response.json()) as { success?: boolean; tiers?: unknown }
      if (data?.success && Array.isArray(data?.tiers)) {
        const filtered = normalizePricingTiers(data.tiers as PublicPricingTier[])
        // Only ever replace the server-rendered plans with a non-empty list:
        // an empty grid is what used to shove the rest of the page around.
        if (filtered.length > 0) setTiers(filtered)
      }
    } catch (err) {
      console.error('Error fetching pricing:', err)
    } finally {
      setPricingLoaded(true)
    }
  }

  const fetchCurrentTier = async () => {
    try {
      const response = await fetch(API_ENDPOINTS.usage.stats, {
        headers: await getDefaultHeaders(),
      })

      if (response.ok) {
        const data = (await response.json()) as { tier?: UsageTier }
        if (data?.tier) setCurrentTier(data.tier)
      }
    } catch (err) {
      console.error('Error fetching current tier:', err)
    } finally {
      setLoading(false)
    }
  }

  // The tier needs a session token, which exists only once Clerk has loaded a
  // signed-in session; asking earlier, or signed out, is a guaranteed 401.
  useEffect(() => {
    if (!authSettled) return
    if (isSignedIn || !isClerkConfigured()) fetchCurrentTier()
    else setLoading(false)
  }, [authSettled, isSignedIn])

  useEffect(() => {
    fetchPricing()

    // Handle Stripe redirect states
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      const checkout = url.searchParams.get('checkout')
      if (checkout === 'success') setSuccess('Subscription updated successfully.')
      if (checkout === 'cancelled') setError('Checkout cancelled.')
      setPendingIntent(readCheckoutIntent(url.search))
    }
  }, [])

  const openBillingPortal = async () => {
    const portalResponse = await fetch(API_ENDPOINTS.payments.portal, {
      method: 'POST',
      headers: await getDefaultHeaders(),
      body: JSON.stringify({
        return_url: typeof window !== 'undefined' ? window.location.href : '',
      }),
    })

    if (!portalResponse.ok) {
      const portalData = (await portalResponse.json().catch(() => ({}))) as BillingErrorBody
      throw new Error(portalData.detail?.error || portalData.error || 'Failed to open billing portal')
    }

    const portalData = (await portalResponse.json()) as { url?: string }
    if (portalData.url && typeof window !== 'undefined') {
      window.location.assign(portalData.url)
    }
  }

  const handleUpgrade = async (tier: UsageTier, cycle: BillingCycle = billingCycle) => {
    if (tier === currentTier) return

    setUpgrading(tier)
    setError(null)
    setSuccess(null)

    try {
      if (!isSignedIn) {
        router.push(signUpPathFor(tier, cycle))
        return
      }

      const tierData = tiers.find((t) => t.id === tier)
      if (!tierData) throw new Error('Unknown tier')

      // Downgrades/cancellations are handled in the Stripe customer portal.
      if (tier === 'free' && currentTier && currentTier !== 'free') {
        await openBillingPortal()
        return
      }

      const stripePriceId =
        cycle === 'monthly'
          ? tierData.stripe_price_id_monthly
          : tierData.stripe_price_id_yearly

      if (!stripePriceId) {
        throw new Error(
          cycle === 'yearly'
            ? 'Yearly billing is not available for this plan yet.'
            : 'This plan is not available for checkout yet.'
        )
      }

      const checkoutResponse = await fetch(API_ENDPOINTS.payments.checkout, {
        method: 'POST',
        headers: await getDefaultHeaders(),
        body: JSON.stringify({
          price_id: stripePriceId,
          success_url: `${window.location.origin}/pricing?checkout=success`,
          cancel_url: `${window.location.origin}/pricing?checkout=cancelled`,
        }),
      })

      if (!checkoutResponse.ok) {
        const checkoutData = (await checkoutResponse.json().catch(() => ({}))) as BillingErrorBody
        if (checkoutResponse.status === 409 && checkoutData.error_code === ALREADY_SUBSCRIBED) {
          await openBillingPortal()
          return
        }
        throw new Error(checkoutData.detail?.error || checkoutData.error || 'Failed to create checkout session')
      }

      const checkoutData = (await checkoutResponse.json()) as { url?: string }
      if (checkoutData.url && typeof window !== 'undefined') {
        window.location.assign(checkoutData.url)
        return
      }

      throw new Error('Failed to create checkout session')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upgrade. Please try again.')
    } finally {
      setUpgrading(null)
    }
  }

  const manageBilling = async (tier: UsageTier) => {
    setUpgrading(tier)
    setError(null)
    try {
      await openBillingPortal()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open billing portal')
    } finally {
      setUpgrading(null)
    }
  }

  const resumeCheckout = useEffectEvent((intent: CheckoutIntent) => {
    setPendingIntent(null)
    setBillingCycle(intent.billing)
    router.replace('/pricing')
    void handleUpgrade(intent.tier, intent.billing)
  })

  useEffect(() => {
    if (!pendingIntent || !authSettled || !pricingLoaded || loading) return
    if (isClerkConfigured() && !isSignedIn) return
    resumeCheckout(pendingIntent)
  }, [pendingIntent, authSettled, pricingLoaded, loading, isSignedIn])

  const getButtonText = (tier: UsageTier) => {
    if (loading || !pricingLoaded) return 'Loading…'
    if (upgrading === tier) return 'Processing…'
    if (tier === currentTier) return 'Current Plan'
    if (tier === 'free' && currentTier && currentTier !== 'free') return 'Manage in Portal'
    return TIER_POSITIONING[tier as Exclude<UsageTier, 'business'>]?.cta || 'Checkout'
  }

  // Pro carries the ledger's one filled button; the other plans and the
  // current plan take the secondary shape (DESIGN.md → Components → Buttons).
  const getButtonClassName = (tier: UsageTier) =>
    buttonVariants({
      variant: tier === 'pro' && tier !== currentTier ? 'default' : 'outline',
      className: 'w-full',
    })

  const billingButton = (cycle: BillingCycle, label: React.ReactNode) => {
    const selected = billingCycle === cycle
    return (
      <button
        type="button"
        onClick={() => setBillingCycle(cycle)}
        aria-pressed={selected}
        className={`inline-flex min-h-11 items-center gap-2 px-5 font-semibold md:min-h-10 ${
          selected ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
        }`}
      >
        {label}
      </button>
    )
  }

  return (
    <AppShell
      board
      className="pt-8 pb-16"
      top={
        <PageTop
          plain
          title="Pricing for brand-safe content"
          lead="Start free. Move to Starter when you publish regularly, and to Pro when drafts have to sound like the brand every time."
        >
          <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div
              className="inline-flex rounded-xs border-2 border-foreground bg-card"
              role="group"
              aria-label="Billing cycle"
            >
              {billingButton('monthly', 'Monthly')}
              {billingButton('yearly', 'Yearly')}
            </div>
            <span className="font-semibold">Yearly saves 17%</span>
          </div>

          {success && (
            <p className="notice mt-6 max-w-2xl text-success" role="status">
              {success}
            </p>
          )}
          {error && (
            <p
              className="mt-6 max-w-2xl border-l-4 border-destructive bg-card px-4 py-3 text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}
        </PageTop>
      }
    >
      <section
        aria-label="Plans"
        className="sheet grid grid-cols-1 divide-y divide-border md:grid-cols-3 md:grid-rows-[repeat(4,auto)] md:divide-x md:divide-y-0"
      >
        {tiers.map((tier) => {
          const price = billingCycle === 'monthly' ? tier.price_monthly : tier.price_yearly
          const perMonth =
            billingCycle === 'yearly' && tier.price_yearly > 0
              ? Math.round(tier.price_yearly / 12)
              : tier.price_monthly
          const isCurrent = tier.id === currentTier
          const positioning = TIER_POSITIONING[tier.id as Exclude<UsageTier, 'business'>]
          const stripePriceId =
            billingCycle === 'monthly' ? tier.stripe_price_id_monthly : tier.stripe_price_id_yearly
          const stripeAvailable = tier.id === 'free' || Boolean(stripePriceId)
          const checkoutPending = loading || !pricingLoaded

          return (
            // Four rows shared across the plans, so the prices, the buttons
            // and the lists line up whatever each one has to say.
            <article
              key={tier.id}
              aria-labelledby={`plan-${tier.id}`}
              className="p-6 sm:p-8 md:row-span-4 md:grid md:grid-rows-subgrid md:gap-y-0"
            >
              <div>
                {/* h2, not h3: the only heading above it is the page h1. */}
                <h2 id={`plan-${tier.id}`} className="text-section-title">
                  {tier.name}
                </h2>
                {isCurrent && <p className="mt-1 font-semibold text-success">Your current plan</p>}
                <p className="mt-2 text-pretty">
                  {positioning?.valueProp || tier.description || ''}
                </p>
              </div>

              <div className="pt-6">
                <p className="flex items-baseline gap-2">
                  <span className="text-5xl font-extrabold tracking-tight tabular-nums">
                    ${price === 0 ? '0' : perMonth}
                  </span>
                  <span className="text-muted-foreground">a month</span>
                </p>
                {billingCycle === 'yearly' && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {price > 0 ? `$${price} billed annually` : 'Free either way'}
                  </p>
                )}
              </div>

              <div className="pt-6">
                {/* A visitor not known to be signed in gets a sign-up link
                    at once (offerSignUp). For a signed-in one, while the
                    plans are still the server-rendered ones we do not know
                    the Stripe price ids yet, so the button stays disabled
                    ("Loading…") until the fetch settles. A paid plan
                    without a price id for this cycle cannot be bought online;
                    say so rather than offer a checkout that can only fail. */}
                {offerSignUp && (!pricingLoaded || stripeAvailable) ? (
                  <Link
                    href={signUpPathFor(tier.id, billingCycle)}
                    className={getButtonClassName(tier.id)}
                  >
                    {positioning?.cta || 'Get started'}
                  </Link>
                ) : isCurrent && tier.id !== 'free' ? (
                  <button
                    type="button"
                    onClick={() => manageBilling(tier.id)}
                    disabled={upgrading !== null}
                    className={getButtonClassName(tier.id)}
                  >
                    {upgrading === tier.id ? 'Opening…' : 'Manage or cancel'}
                  </button>
                ) : checkoutPending || stripeAvailable ? (
                  <button
                    type="button"
                    onClick={() => !isCurrent && handleUpgrade(tier.id)}
                    disabled={checkoutPending || isCurrent || upgrading !== null}
                    className={getButtonClassName(tier.id)}
                  >
                    {getButtonText(tier.id)}
                  </button>
                ) : (
                  <>
                    <button type="button" disabled className={getButtonClassName(tier.id)}>
                      Checkout unavailable
                    </button>
                    <p className="mt-3 text-sm text-muted-foreground">
                      Online checkout is not set up for this plan yet.{' '}
                      <a href={`mailto:${SUPPORT_EMAIL}`} className="underline underline-offset-2">
                        Email us
                      </a>{' '}
                      to subscribe.
                    </p>
                  </>
                )}
              </div>

              <div className="pt-8">
                <h3 className="font-bold">What you get</h3>
                <ul className="mt-2 divide-y divide-border border-y border-border">
                  <li className="py-2.5">{limitsLabel(tier)}</li>
                  {tier.features
                    .filter((feature) => !/generations per month$/i.test(feature))
                    .map((feature) => (
                      <li key={feature} className="py-2.5">
                        {feature}
                      </li>
                    ))}
                </ul>
              </div>
            </article>
          )
        })}
      </section>

      <p className="mt-6 max-w-prose text-[0.9375rem] leading-relaxed">
        Paid plans renew automatically each month or year, at the price shown, until you cancel.
        Cancel any time from the customer portal; you keep your plan to the end of the period you
        paid for, and we do not refund partial periods unless the law requires it. Details are in
        the{' '}
        <Link href="/terms" className="label-link">
          Terms of Service
        </Link>
        .
      </p>

      <section className="sheet mt-10 p-6 sm:p-8" aria-labelledby="compare-heading">
        <h2 id="compare-heading" className="text-section-title">
          Side by side
        </h2>
        <div className="mt-5 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b-2 border-foreground">
                <th scope="col" className="py-3 pr-6 text-left font-semibold">
                  Feature
                </th>
                {tiers.map((tier) => (
                  <th key={tier.id} scope="col" className="px-3 py-3 text-left font-semibold sm:w-36">
                    {tier.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {COMPARISON_ROWS.filter(
                (row) =>
                  row.name !== RESEARCH_MODE_FEATURE ||
                  tiers.some((tier) => tier.features.includes(RESEARCH_MODE_FEATURE))
              ).map((row) => (
                <tr key={row.name}>
                  <th scope="row" className="py-3 pr-6 text-left font-normal">
                    {row.name}
                  </th>
                  {tiers.map((tier) => {
                    const included = row[tier.id as Exclude<UsageTier, 'business'>] ?? false
                    return (
                      <td
                        key={tier.id}
                        className={`px-3 py-3 ${included ? 'font-semibold' : 'text-muted-foreground'}`}
                      >
                        {included ? 'Yes' : 'No'}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="sheet mt-10 p-6 sm:p-8" aria-labelledby="faq-heading">
        <h2 id="faq-heading" className="text-section-title">
          Questions people ask first
        </h2>
        <dl className="mt-6 grid gap-x-12 gap-y-8 md:grid-cols-2">
          {PRICING_FAQ.map((faq) => (
            <div key={faq.q}>
              <dt>
                <h3 className="text-card-title">{faq.q}</h3>
              </dt>
              <dd className="mt-2 leading-relaxed">{faq.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-14">
        <h2 className="text-section-title">Try it on one post first</h2>
        <p className="mt-2 max-w-xl text-lg">
          The free plan is enough to see whether the drafts sound like you.
        </p>
        <Link href="/sign-up" className="cta-primary mt-6 h-12 rounded-xs px-7 text-base">
          Start Creating for Free
        </Link>
      </section>
    </AppShell>
  )
}
