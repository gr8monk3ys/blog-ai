'use client'

import Link from 'next/link'
import SiteHeader from '../components/SiteHeader'
import SiteFooter from '../components/SiteFooter'
import VoiceCheck from '../components/home/VoiceCheck'
import { useAuth } from '../lib/clerk-ui'
import { features } from '../lib/features'
import { FALLBACK_PRICING_TIERS } from './pricing/tiers'
import {
  EXPORTS,
  MEASURES,
  REMIX_FORMATS,
  STAGES,
  TOOL_CATEGORY_LINKS,
  VOICE_RULES,
} from './_home/data'

// The home page as a brand standards manual (surface brief: app-homepageclient).
// Chapters 1.0–5.0 on a 12-column grid with ruled heads; the ultramarine field
// owns the free voice check and the closing band. Motion is scroll-driven CSS
// (globals.css → MANUAL MOTION): every element is visible without it.

function ChapterHead({ number, title, id }: { number: string; title: string; id: string }) {
  return (
    <header className="manual-head grid grid-cols-12 gap-x-6 border-t-2 border-foreground pt-4">
      <p data-voice="display" className="manual-numeral col-span-12 font-display text-[clamp(4rem,11vw,9rem)] font-extrabold leading-[0.8] tracking-[-0.05em] text-primary md:col-span-3">
        {number}
      </p>
      <h2 id={id} className="text-page-title col-span-12 mt-4 max-w-3xl md:col-span-9 md:mt-0">
        {title}
      </h2>
    </header>
  )
}

export default function Home(): React.ReactElement {
  const isClerkConfigured = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  const { isLoaded, isSignedIn } = useAuth()
  const signedIn = isClerkConfigured && isLoaded && isSignedIn
  const signUpHref = isClerkConfigured ? '/sign-up' : '/auth'
  const research = features.webResearch
  const stages = STAGES.filter((stage) => research || !stage.needsResearch)
  const tiers = FALLBACK_PRICING_TIERS

  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="min-h-screen">
        {/* 1.0 — the standard, and the free check that applies it */}
        <section
          aria-labelledby="fit-title"
          className="mx-auto grid max-w-7xl grid-cols-12 gap-x-6 gap-y-10 px-4 pb-16 pt-8 sm:px-6 lg:px-8 lg:pb-24 lg:pt-12"
        >
          <div className="col-span-12 flex flex-col lg:col-span-7">
            <p
              aria-hidden="true"
              data-voice="display"
              className="font-display text-[clamp(5rem,14vw,11rem)] font-extrabold leading-[0.78] tracking-[-0.05em] text-primary"
            >
              1.0
            </p>
            {/* The h1 is the LCP element and paints in the server HTML. */}
            <h1 id="fit-title" className="text-display mt-8 max-w-[14ch]">
              Write your voice down once. Every post meets the standard.
            </h1>
            <p className="mt-6 max-w-[58ch] text-lg leading-relaxed text-muted-foreground">
              Blog AI learns your brand voice from writing you already did, drafts each post in
              stages with that voice in every prompt, and scores the result against it before you
              publish.
            </p>

            <table className="mt-10 w-full max-w-2xl border-collapse text-left">
              <caption className="label-mono pb-2 text-left">1.0.1&ensp;What the standard covers</caption>
              <thead>
                <tr className="border-y-2 border-foreground">
                  <th scope="col" className="w-1/2 py-2 pr-4 font-semibold">Do</th>
                  <th scope="col" className="w-1/2 py-2 font-semibold">Don&rsquo;t</th>
                </tr>
              </thead>
              <tbody>
                {VOICE_RULES.map((rule) => (
                  <tr key={rule.do} className="border-b border-border">
                    <td className="py-3 pr-4 align-top">{rule.do}</td>
                    <td className="py-3 align-top text-muted-foreground line-through decoration-primary decoration-2">
                      {rule.dont}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href={signedIn ? '/generate' : signUpHref}
                className="cta-primary h-12 px-7 text-base"
              >
                {signedIn ? 'Write a post' : 'Start free — 3 posts'}
              </Link>
              <Link href="/pricing" className="cta-secondary h-12 px-7 text-base">
                See plans
              </Link>
            </div>
          </div>

          <div id="check" className="col-span-12 scroll-mt-24 lg:col-span-5">
            <VoiceCheck signUpHref={signUpHref} />
          </div>
        </section>

        {/* 2.0 — what gets measured */}
        <section aria-labelledby="standard-title" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-28">
          <ChapterHead number="2.0" id="standard-title" title="Your voice, measured from your own samples" />
          <div className="mt-12 grid grid-cols-12 gap-x-6">
            <p className="col-span-12 max-w-[60ch] text-lg leading-relaxed text-muted-foreground md:col-span-9 md:col-start-4">
              Upload a few posts, emails or pages you&rsquo;re proud of. Blog AI reads them on four
              axes and keeps the result as your voice profile. Every draft is written with it and
              scored against it.
            </p>
            <dl className="col-span-12 mt-10 md:col-span-9 md:col-start-4">
              {MEASURES.map((measure) => (
                <div
                  key={measure.ref}
                  className="manual-row grid grid-cols-[4rem_1fr] gap-x-4 border-t border-foreground py-6 sm:grid-cols-[5rem_12rem_1fr]"
                >
                  <dt className="contents">
                    <span className="label-mono pt-1.5">{measure.ref}</span>
                    <span className="text-section-title">{measure.name}</span>
                  </dt>
                  <dd className="col-start-2 mt-2 max-w-[48ch] text-muted-foreground sm:col-start-3 sm:mt-1.5">
                    {measure.reads}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* 3.0 — the procedure, one stage at a time */}
        <section aria-labelledby="pipeline-title" className="bg-muted">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-28">
            <ChapterHead number="3.0" id="pipeline-title" title="Every post goes through the same procedure" />
            <div className="mt-12 grid grid-cols-12 gap-x-6">
              <div className="col-span-12 md:col-span-3">
                <p className="max-w-[30ch] text-muted-foreground md:sticky md:top-28">
                  Not one prompt. {stages.length} small steps, each tested on its own, so a bad draft
                  can be traced to the step that made it.
                </p>
              </div>
              <ol className="manual-procedure relative col-span-12 mt-8 md:col-span-9 md:mt-0">
                {stages.map((stage, index) => (
                  <li
                    key={stage.name}
                    className="manual-stage grid grid-cols-[4rem_1fr] gap-x-4 border-t border-foreground py-7 pl-6 sm:grid-cols-[5rem_1fr_auto] sm:pl-8"
                  >
                    <span className="label-mono pt-2">3.{index + 1}</span>
                    <div>
                      <h3 className="text-section-title">{stage.name}</h3>
                      <p className="mt-2 max-w-[52ch] text-muted-foreground">{stage.does}</p>
                    </div>
                    {stage.plan ? (
                      <span className="label-mono col-start-2 mt-3 self-start text-primary sm:col-start-3 sm:mt-2.5">
                        {stage.plan} plan
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* 4.0 — where the work goes */}
        <section aria-labelledby="output-title" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-28">
          <ChapterHead number="4.0" id="output-title" title="One post, every place you publish" />
          <div className="mt-12 grid grid-cols-12 gap-x-6 gap-y-12">
            <div className="col-span-12 md:col-span-4 md:col-start-4">
              <h3 className="label-mono border-b-2 border-foreground pb-2 text-foreground">4.1&ensp;Export</h3>
              <ul className="mt-2">
                {EXPORTS.map((format) => (
                  <li key={format} className="manual-row border-b border-border py-2.5 text-lg">
                    {format}
                  </li>
                ))}
              </ul>
            </div>
            <div className="col-span-12 md:col-span-5">
              <h3 className="label-mono border-b-2 border-foreground pb-2 text-foreground">
                4.2&ensp;Remix into {REMIX_FORMATS.length} formats
              </h3>
              <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 sm:gap-x-6">
                {REMIX_FORMATS.map((format) => (
                  <li key={format} className="manual-row border-b border-border py-2.5">
                    {format}
                  </li>
                ))}
              </ul>
            </div>
            <div className="col-span-12 md:col-span-9 md:col-start-4">
              <h3 className="label-mono border-b-2 border-foreground pb-2 text-foreground">
                4.3&ensp;29 writing tools in 8 categories
              </h3>
              <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
                {TOOL_CATEGORY_LINKS.map((category) => (
                  <li key={category.key}>
                    <Link
                      href={`/tools/category/${category.key}`}
                      className="ink-underline inline-flex min-h-11 items-center font-semibold hover:text-primary"
                    >
                      {category.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* 5.0 — plans, priced per post */}
        <section aria-labelledby="plans-title" className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8 lg:pb-28">
          <ChapterHead number="5.0" id="plans-title" title="Priced by the post" />
          <div className="mt-12 grid grid-cols-12 gap-x-6">
            <ol className="col-span-12 grid grid-cols-1 border-t-2 border-foreground md:col-span-9 md:col-start-4 md:grid-cols-3">
              {tiers.map((tier) => (
                <li
                  key={tier.id}
                  className="manual-row flex flex-col border-b border-foreground py-6 md:border-b-0 md:border-l md:px-6 md:first:border-l-0 md:first:pl-0"
                >
                  <h3 className="text-card-title">{tier.name}</h3>
                  <p className="mt-3">
                    <span data-voice="display" className="font-display text-5xl font-extrabold tabular-nums tracking-[-0.04em]">
                      ${tier.price_monthly}
                    </span>
                    <span className="text-muted-foreground"> /month</span>
                  </p>
                  <p className="mt-1 font-semibold text-primary">
                    {tier.generations_per_month} posts a month
                  </p>
                  <p className="mt-3 text-sm text-muted-foreground">{tier.description}</p>
                </li>
              ))}
            </ol>
            <p className="col-span-12 mt-6 md:col-span-9 md:col-start-4">
              <Link href="/pricing" className="ink-underline font-semibold hover:text-primary">
                Compare what each plan includes
              </Link>
            </p>
          </div>
        </section>

        {/* Closing band: the field, and the one action */}
        <section aria-labelledby="close-title" className="manual-close bg-field text-field-foreground">
          <div className="mx-auto grid max-w-7xl grid-cols-12 gap-x-6 px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
            <h2 id="close-title" className="text-display col-span-12 max-w-[16ch] md:col-span-9 md:col-start-4">
              Check your next draft before anyone else reads it.
            </h2>
            <div className="col-span-12 mt-10 flex flex-col gap-3 sm:flex-row md:col-span-9 md:col-start-4">
              <a
                href="#check"
                className="inline-flex h-12 items-center justify-center bg-field-foreground px-7 font-semibold text-field transition-colors hover:bg-foreground hover:text-background"
              >
                Score a draft free
              </a>
              <Link
                href={signedIn ? '/generate' : signUpHref}
                className="inline-flex h-12 items-center justify-center border border-field-foreground px-7 font-semibold transition-colors hover:bg-field-foreground hover:text-field"
              >
                {signedIn ? 'Write a post' : 'Start free — 3 posts'}
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  )
}
