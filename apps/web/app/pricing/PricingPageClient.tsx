'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckIcon, MinusIcon } from '@heroicons/react/24/outline'
import SiteHeader from '../../components/SiteHeader'
import SiteFooter from '../../components/SiteFooter'
import { Badge } from '../../components/ui/Badge'
import { buttonVariants } from '../../components/ui/Button'
import { isClerkConfigured, useAuth, useClerkUnavailable } from '../../lib/clerk-ui'
import { UsageTier } from '../../types/usage'
import { API_ENDPOINTS, getDefaultHeaders } from '../../lib/api'
import { RESEARCH_MODE_FEATURE, normalizePricingTiers, type PublicPricingTier } from './tiers'
import { formatNumber } from '@/lib/format'

type BillingCycle = 'monthly' | 'yearly'

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'support@lscaturchio.xyz'

const TIER_POSITIONING: Record<Exclude<UsageTier, 'business'>, {
  valueProp: string
  cta: string
}> = {
  free: {
    valueProp: 'Check drafts against your voice and write your first three posts.',
    cta: 'Start free',
  },
  starter: {
    valueProp: 'Train your own voice once and publish a post or two every week in it.',
    cta: 'Choose Creator',
  },
  pro: {
    valueProp: 'Run clients, products or authors side by side, in bulk, with the SEO loop on.',
    cta: 'Choose Team',
  },
}

const COMPARISON_ROWS: Array<{ name: string } & Record<Exclude<UsageTier, 'business'>, boolean | string>> = [
  { name: 'Posts a month', free: '3', starter: '20', pro: '60' },
  { name: 'Trained brand voices', free: false, starter: '1', pro: '5' },
  { name: 'Free voice checks', free: true, starter: true, pro: true },
  { name: 'Blog post generation', free: true, starter: true, pro: true },
  { name: 'Book generation', free: false, starter: true, pro: true },
  { name: RESEARCH_MODE_FEATURE, free: false, starter: true, pro: true },
  { name: 'Bulk generation from CSV', free: false, starter: false, pro: true },
  { name: 'SEO optimisation loop', free: false, starter: false, pro: true },
  { name: 'AI images', free: false, starter: false, pro: true },
]

const FAQ = [
  {
    q: 'What counts as a post?',
    a: 'Each generation counts as one: a blog post, a book, a tool run or a remix. Voice checks and edits never count.',
  },
  {
    q: 'Creator or Team?',
    a: 'Creator if one person publishes in one voice. Team if you write for several clients, products or authors, or want bulk generation and the SEO loop.',
  },
  {
    q: 'What happens when I run out?',
    a: 'New generations stop until your month resets or you upgrade. Everything you already wrote stays yours to edit and export.',
  },
  {
    q: 'Do unused posts roll over?',
    a: 'No. Limits reset each billing month, so pick the plan for your steady publishing pace.',
  },
  {
    q: 'Can I change plans anytime?',
    a: 'Yes. Upgrades apply immediately; downgrades take effect at the end of the billing period.',
  },
  {
    q: 'How do I pay?',
    a: 'By card, through Stripe checkout.',
  },
]

interface PricingPageClientProps {
  /**
   * Plans resolved on the server (see ./tiers). They are rendered in the
   * document, so the ledger never grows after hydration.
   */
  initialTiers: PublicPricingTier[]
}

// The pricing page on the notebook: an index header, the plans as a ledger
// on tinted paper (DESIGN.md → Components → Cards / Rows), the comparison as
// a hairline table, the FAQ as a definition list. Nothing animates itself in.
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

  const router = useRouter()
  const { isLoaded, isSignedIn } = useAuth()
  const clerkUnavailable = useClerkUnavailable()
  const authSettled = isLoaded || clerkUnavailable

  const fetchPricing = async () => {
    try {
      const response = await fetch(API_ENDPOINTS.payments.pricing, {
        headers: await getDefaultHeaders(),
      })

      if (!response.ok) {
        throw new Error('Failed to load pricing')
      }

      const data = await response.json()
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
        const data = await response.json()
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
    }
  }, [])

  const handleUpgrade = async (tier: UsageTier) => {
    if (tier === currentTier) return

    setUpgrading(tier)
    setError(null)
    setSuccess(null)

    try {
      if (!isSignedIn) {
        router.push('/sign-in?redirect_url=/pricing')
        return
      }

      const tierData = tiers.find((t) => t.id === tier)
      if (!tierData) throw new Error('Unknown tier')

      // Downgrades/cancellations are handled in the Stripe customer portal.
      if (tier === 'free' && currentTier && currentTier !== 'free') {
        const portalResponse = await fetch(API_ENDPOINTS.payments.portal, {
          method: 'POST',
          headers: await getDefaultHeaders(),
          body: JSON.stringify({
            return_url: typeof window !== 'undefined' ? window.location.href : '',
          }),
        })

        if (!portalResponse.ok) {
          const portalData = await portalResponse.json().catch(() => ({}))
          throw new Error(portalData.detail?.error || portalData.error || 'Failed to open billing portal')
        }

        const portalData = await portalResponse.json()
        if (portalData.url && typeof window !== 'undefined') {
          window.location.assign(portalData.url)
          return
        }
        return
      }

      const stripePriceId =
        billingCycle === 'monthly'
          ? tierData.stripe_price_id_monthly
          : tierData.stripe_price_id_yearly

      if (!stripePriceId) {
        throw new Error(
          billingCycle === 'yearly'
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
        const checkoutData = await checkoutResponse.json().catch(() => ({}))
        throw new Error(checkoutData.detail?.error || checkoutData.error || 'Failed to create checkout session')
      }

      const checkoutData = await checkoutResponse.json()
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

  const getButtonText = (tier: UsageTier) => {
    if (loading || !pricingLoaded) return 'Loading…'
    if (upgrading === tier) return 'Processing…'
    if (tier === currentTier) return 'Current Plan'
    if (tier === 'free' && currentTier && currentTier !== 'free') return 'Manage in Portal'
    return TIER_POSITIONING[tier as Exclude<UsageTier, 'business'>]?.cta || 'Checkout'
  }

  // Team sits on the ultramarine field, so its button is the white block the
  // field's other actions use; the other plans take the outlined shape.
  const getButtonClassName = (tier: UsageTier) =>
    tier === 'pro' && tier !== currentTier
      ? 'inline-flex h-12 w-full items-center justify-center bg-primary px-6 font-semibold text-primary-foreground transition-colors hover:bg-foreground hover:text-background disabled:opacity-70 md:bg-field-foreground md:text-field'
      : buttonVariants({ variant: 'outline', size: 'lg', className: 'w-full' })

  const billingButton = (cycle: BillingCycle, label: React.ReactNode) => {
    const selected = billingCycle === cycle
    return (
      <button
        type="button"
        onClick={() => setBillingCycle(cycle)}
        aria-pressed={selected}
        className={`inline-flex h-10 items-center gap-2 px-4 text-sm font-semibold transition-colors ${
          selected ? 'bg-foreground text-background' : 'text-foreground hover:bg-muted'
        }`}
      >
        {label}
      </button>
    )
  }

  const comparisonRows = COMPARISON_ROWS.filter(
    (row) =>
      row.name !== RESEARCH_MODE_FEATURE ||
      tiers.some((tier) => tier.features.includes(RESEARCH_MODE_FEATURE))
  )

  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="min-h-screen">
        {/* 5.0 — the plans chapter of the manual */}
        <section className="mx-auto grid max-w-7xl grid-cols-12 gap-x-6 px-4 pb-12 pt-8 sm:px-6 lg:px-8 lg:pt-12">
          <p
            aria-hidden="true"
            data-voice="display"
            className="col-span-12 font-display text-[clamp(5rem,14vw,11rem)] font-extrabold leading-[0.78] tracking-[-0.05em] text-primary md:col-span-3"
          >
            5.0
          </p>
          <header className="col-span-12 mt-8 md:col-span-9 md:mt-0">
            <h1 className="text-display max-w-[14ch]">Priced by the post.</h1>
            <p className="mt-6 max-w-[56ch] text-lg leading-relaxed text-muted-foreground">
              Every plan writes in your trained voice and checks drafts against it. You choose how
              many posts a month and how many voices.
            </p>
            <div
              className="mt-8 inline-flex items-center border border-foreground"
              role="group"
              aria-label="Billing cycle"
            >
              {billingButton('monthly', 'Monthly')}
              {billingButton(
                'yearly',
                <>
                  Yearly <span className="label-mono text-current">2 months free</span>
                </>
              )}
            </div>
            {success && (
              <p className="mt-6 max-w-2xl border border-success px-4 py-2 text-sm text-success" role="status">
                {success}
              </p>
            )}
            {error && (
              <p className="mt-6 max-w-2xl border border-destructive px-4 py-2 text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
          </header>
        </section>

        {/* 5.1 — the plans, as three spec columns on one rule */}
        <section aria-labelledby="plans-heading" className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
          <h2 id="plans-heading" className="sr-only">Plans</h2>
          <div className="grid grid-cols-1 border-t-2 border-foreground md:grid-cols-3">
            {tiers.map((tier, index) => {
              const price = billingCycle === 'monthly' ? tier.price_monthly : tier.price_yearly
              const perMonth = billingCycle === 'yearly' && tier.price_yearly > 0
                ? Math.round(tier.price_yearly / 12)
                : tier.price_monthly
              const isTeam = tier.id === 'pro'
              const isCurrent = tier.id === currentTier
              const positioning = TIER_POSITIONING[tier.id as Exclude<UsageTier, 'business'>]
              const stripePriceId =
                billingCycle === 'monthly'
                  ? tier.stripe_price_id_monthly
                  : tier.stripe_price_id_yearly
              const stripeAvailable = tier.id === 'free' || Boolean(stripePriceId)
              const checkoutPending = loading || !pricingLoaded

              return (
                <div
                  key={tier.id}
                  className={`flex flex-col border-b border-foreground py-8 md:border-b-0 md:border-l md:px-8 md:first:border-l-0 md:first:pl-0 ${
                    isTeam ? 'md:bg-field md:text-field-foreground md:!px-8' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-baseline gap-3">
                    <h3 className="text-page-title">
                      <span aria-hidden="true" className={`label-mono mr-3 align-middle ${isTeam ? 'md:text-field-foreground/85' : ''}`}>
                        5.1.{index + 1}
                      </span>
                      {tier.name}
                    </h3>
                    {isCurrent ? <Badge variant="success">Current plan</Badge> : null}
                  </div>

                  <p className="mt-6 flex items-baseline gap-2">
                    <span data-voice="display" className="font-display text-6xl font-extrabold tabular-nums tracking-[-0.04em]">
                      ${price === 0 ? '0' : perMonth}
                    </span>
                    <span className={isTeam ? 'md:text-field-foreground/85' : 'text-muted-foreground'}>/ month</span>
                  </p>
                  <p className={`mt-1 text-sm ${isTeam ? 'md:text-field-foreground/85' : 'text-muted-foreground'}`}>
                    {price === 0 ? 'Free forever' : billingCycle === 'yearly' ? `$${price} billed yearly` : 'Billed monthly'}
                  </p>

                  <p className={`mt-6 text-xl font-bold tabular-nums ${isTeam ? 'md:text-field-foreground' : 'text-primary'}`}>
                    {formatNumber(tier.generations_per_month ?? tier.monthly_limit ?? 0)} posts a month
                  </p>
                  <p className={`mt-2 ${isTeam ? 'md:text-field-foreground/90' : 'text-muted-foreground'}`}>
                    {positioning?.valueProp}
                  </p>

                  <ul className={`mt-6 grow border-t ${isTeam ? 'border-foreground md:border-field-foreground' : 'border-foreground'}`}>
                    {tier.features.map((feature) => (
                      <li
                        key={feature}
                        className={`flex items-start gap-3 border-b py-3 text-sm ${
                          isTeam ? 'border-border md:border-field-foreground/40' : 'border-border'
                        }`}
                      >
                        <CheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  {/* While the plans are still the server-rendered ones we do
                      not know the Stripe price ids yet, so the button stays
                      disabled ("Loading…") until the fetch settles. A paid plan
                      without a price id for this cycle cannot be bought online;
                      say so rather than offer a checkout that can only fail. */}
                  <div className="mt-8">
                    {checkoutPending || stripeAvailable ? (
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
                        <p className={`mt-3 text-sm ${isTeam ? 'md:text-field-foreground/90' : 'text-muted-foreground'}`}>
                          Online checkout isn&rsquo;t set up for this plan yet.{' '}
                          <a href={`mailto:${SUPPORT_EMAIL}`} className="ink-underline font-semibold">
                            Email us
                          </a>{' '}
                          to subscribe.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* 5.2 — the comparison as a spec table */}
        <section aria-labelledby="compare-heading" className="mx-auto grid max-w-7xl grid-cols-12 gap-x-6 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="manual-head col-span-12 grid grid-cols-12 gap-x-6 border-t-2 border-foreground pt-4">
            <p data-voice="display" className="manual-numeral col-span-12 font-display text-[clamp(3rem,7vw,5.5rem)] font-extrabold leading-[0.85] tracking-[-0.05em] text-primary md:col-span-3">
              5.2
            </p>
            <h2 id="compare-heading" className="text-page-title col-span-12 mt-3 md:col-span-9 md:mt-0">
              Plan by plan
            </h2>
          </div>
          <div className="col-span-12 mt-10 overflow-x-auto md:col-span-9 md:col-start-4">
            <table className="w-full border-collapse text-left text-sm sm:text-base">
              <thead>
                <tr className="border-b-2 border-foreground">
                  <th scope="col" className="py-3 pr-3 font-semibold sm:pr-6">Feature</th>
                  {tiers.map((tier) => (
                    <th key={tier.id} scope="col" className="px-2 py-3 text-center font-semibold sm:px-4">
                      {tier.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparisonRows.map((row) => (
                  <tr key={row.name} className="manual-row border-b border-border">
                    <th scope="row" className="py-3.5 pr-3 font-normal sm:pr-6">{row.name}</th>
                    {tiers.map((tier) => {
                      const value = row[tier.id as Exclude<UsageTier, 'business'>] ?? false
                      return (
                        <td key={tier.id} className="px-2 py-3.5 text-center sm:px-4">
                          {typeof value === 'string' ? (
                            <span className="font-bold tabular-nums">{value}</span>
                          ) : value ? (
                            <>
                              <CheckIcon className="mx-auto size-5 text-primary" aria-hidden="true" />
                              <span className="sr-only">Included</span>
                            </>
                          ) : (
                            <>
                              <MinusIcon className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
                              <span className="sr-only">Not included</span>
                            </>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 5.3 — questions */}
        <section aria-labelledby="faq-heading" className="mx-auto grid max-w-7xl grid-cols-12 gap-x-6 px-4 pb-20 sm:px-6 lg:px-8 lg:pb-28">
          <div className="manual-head col-span-12 grid grid-cols-12 gap-x-6 border-t-2 border-foreground pt-4">
            <p data-voice="display" className="manual-numeral col-span-12 font-display text-[clamp(3rem,7vw,5.5rem)] font-extrabold leading-[0.85] tracking-[-0.05em] text-primary md:col-span-3">
              5.3
            </p>
            <h2 id="faq-heading" className="text-page-title col-span-12 mt-3 md:col-span-9 md:mt-0">
              Questions
            </h2>
          </div>
          <dl className="col-span-12 mt-10 md:col-span-9 md:col-start-4">
            {FAQ.map((faq) => (
              <div key={faq.q} className="manual-row grid gap-2 border-t border-foreground py-6 md:grid-cols-[18rem_1fr] md:gap-6">
                <dt className="text-card-title">{faq.q}</dt>
                <dd className="max-w-[56ch] text-muted-foreground">{faq.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="pricing-close" className="manual-close bg-field text-field-foreground">
          <div className="mx-auto grid max-w-7xl grid-cols-12 gap-x-6 px-4 py-20 sm:px-6 lg:px-8">
            <h2 id="pricing-close" className="text-display col-span-12 max-w-[16ch] md:col-span-9 md:col-start-4">
              Not sure yet? Score a draft first.
            </h2>
            <div className="col-span-12 mt-10 md:col-span-9 md:col-start-4">
              <Link
                href="/#check"
                className="inline-flex h-12 items-center justify-center bg-field-foreground px-7 font-semibold text-field transition-colors hover:bg-foreground hover:text-background"
              >
                Check a draft free
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  )
}
