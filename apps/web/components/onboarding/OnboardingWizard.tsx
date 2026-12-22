'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'

import {
  WRITING_STYLES,
  TONE_KEYWORDS,
  type WritingStyle,
  type ToneKeyword,
} from '../../types/brand'
import {
  ONBOARDING_STEPS,
  FIRST_CONTENT_OPTIONS,
  TOPIC_SUGGESTIONS,
  type OnboardingFormData,
  type FirstContentType,
} from '../../types/onboarding'
import { markOnboardingComplete } from '../../lib/onboarding'

/* -------------------------------------------------------------------------- */
/*  Constants                                                                  */
/* -------------------------------------------------------------------------- */

const MAX_TONE_KEYWORDS = 5

const INITIAL_FORM_DATA: OnboardingFormData = {
  name: '',
  company: '',
  writingStyle: 'balanced',
  toneKeywords: [],
  sampleWriting: '',
  firstContentType: 'blog-post',
  topicSuggestion: TOPIC_SUGGESTIONS['blog-post'],
}

/* -------------------------------------------------------------------------- */
/*  Props                                                                      */
/* -------------------------------------------------------------------------- */

interface OnboardingWizardProps {
  /** Pre-fill the name field (e.g. from Clerk user profile). */
  initialName?: string
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                  */
/* -------------------------------------------------------------------------- */

function useOnboardingWizardView({
  initialName = '',
}: OnboardingWizardProps) {
  /* ---- state ---- */
  const [step, setStep] = useState(0)
  const [formData, setFormData] = useState<OnboardingFormData>({
    ...INITIAL_FORM_DATA,
    name: initialName,
  })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  /* Focus the first interactive element on each step change. */
  const stepContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      const container = stepContainerRef.current
      if (!container) return
      const firstInput = container.querySelector<HTMLElement>(
        'input, select, textarea, button[data-autofocus]'
      )
      firstInput?.focus()
    })
    return () => clearTimeout(timer)
  }, [step])

  /* ---- navigation helpers ---- */

  const totalSteps = ONBOARDING_STEPS.length

  const goTo = useCallback(
    (target: number) => {
      if (target < 0 || target >= totalSteps) return
      setStep(target)
    },
    [totalSteps]
  )

  const next = useCallback(() => goTo(step + 1), [goTo, step])
  const prev = useCallback(() => goTo(step - 1), [goTo, step])

  /* ---- field updaters ---- */

  const updateField = useCallback(
    <K extends keyof OnboardingFormData>(
      key: K,
      value: OnboardingFormData[K]
    ) => {
      setFormData((prev) => ({ ...prev, [key]: value }))
    },
    []
  )

  const toggleTone = useCallback(
    (keyword: ToneKeyword) => {
      setFormData((prev) => {
        const exists = prev.toneKeywords.includes(keyword)
        if (exists) {
          return {
            ...prev,
            toneKeywords: prev.toneKeywords.filter((k) => k !== keyword),
          }
        }
        if (prev.toneKeywords.length >= MAX_TONE_KEYWORDS) return prev
        return {
          ...prev,
          toneKeywords: [...prev.toneKeywords, keyword],
        }
      })
    },
    []
  )

  const selectContentType = useCallback(
    (type: FirstContentType) => {
      updateField('firstContentType', type)
      updateField('topicSuggestion', TOPIC_SUGGESTIONS[type])
    },
    [updateField]
  )

  /* ---- save brand profile on final step ---- */

  const saveBrandProfile = useCallback(async (): Promise<boolean> => {
    // Only attempt save if user provided meaningful brand voice data.
    const hasBrandData =
      formData.toneKeywords.length > 0 || formData.sampleWriting.trim() !== ''

    if (!hasBrandData) return true

    setSaving(true)
    setSaveError(null)

    try {
      const response = await fetch('/api/brand-profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.company
            ? `${formData.company} Voice`
            : `${formData.name || 'My'} Voice`,
          toneKeywords:
            formData.toneKeywords.length > 0
              ? formData.toneKeywords
              : ['professional'],
          writingStyle: formData.writingStyle,
          exampleContent: formData.sampleWriting || undefined,
        }),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(
          (data as Record<string, string>).error || 'Failed to save brand profile'
        )
      }
      return true
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Could not save brand profile.'
      )
      return false
    } finally {
      setSaving(false)
    }
  }, [formData])

  const handleFinish = useCallback(async () => {
    const ok = await saveBrandProfile()
    // Always mark onboarding complete so the user can proceed.
    // The done step shows the error with retry if the save failed.
    if (ok) {
      markOnboardingComplete()
    }
  }, [saveBrandProfile])

  const buildActivationHref = useCallback((): string => {
    const params = new URLSearchParams()

    if (formData.topicSuggestion.trim()) {
      params.set('topic', formData.topicSuggestion.trim())
    }
    if (formData.toneKeywords.length > 0) {
      params.set('tone', formData.toneKeywords[0] ?? formData.writingStyle)
    } else {
      params.set('tone', formData.writingStyle)
    }
    params.set('source', 'onboarding')
    params.set('contentType', formData.firstContentType)

    return `/bulk?${params.toString()}`
  }, [formData.firstContentType, formData.topicSuggestion, formData.toneKeywords, formData.writingStyle])

  /* ---- keyboard navigation ---- */

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Do not intercept when an input/textarea is focused.
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (e.key === 'ArrowRight') {
        e.preventDefault()
        next()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        prev()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [next, prev])

  /* -------------------------------------------------------------------------- */
  /*  Step renderers                                                             */
  /* -------------------------------------------------------------------------- */

  const renderWelcome = () => (
    <div className="space-y-6">
      <div>
        <h1 className="text-section-title">Welcome to Blog AI</h1>
        <p className="mt-2 text-lg">
          Three short steps, about two minutes, and your drafts start out sounding like you.
        </p>
      </div>

      <div className="space-y-5">
        <div>
          <label
            htmlFor="onboarding-name"
            className="block mb-1 font-semibold"
          >
            Your name
          </label>
          <input
            name="onboarding-name"
            id="onboarding-name"
            type="text"
            value={formData.name}
            onChange={(e) => updateField('name', e.target.value)}
            placeholder="Jane Smith"
            className="input-field block w-full rounded-xs px-3 text-base h-11"
            autoComplete="name"
          />
        </div>

        <div>
          <label
            htmlFor="onboarding-company"
            className="block mb-1 font-semibold"
          >
            Company or brand
            <span className="text-muted-foreground font-normal"> (optional)</span>
          </label>
          <input
            name="onboarding-company"
            id="onboarding-company"
            type="text"
            value={formData.company}
            onChange={(e) => updateField('company', e.target.value)}
            placeholder="Fernwood Coffee"
            className="input-field block w-full rounded-xs px-3 text-base h-11"
            autoComplete="organization"
          />
        </div>
      </div>
    </div>
  )

  const renderBrandVoice = () => (
    <div className="space-y-6">
      <div>
        <h1 className="text-section-title">How do you write?</h1>
        <p className="mt-2 text-lg">Pick what fits. You can change all of it later.</p>
      </div>

      {/* Writing style dropdown */}
      <div>
        <label
          htmlFor="onboarding-writing-style"
          className="block mb-1 font-semibold"
        >
          Writing style
        </label>
        <select
          name="onboarding-writing-style"
          id="onboarding-writing-style"
          value={formData.writingStyle}
          onChange={(e) =>
            updateField('writingStyle', e.target.value as WritingStyle)
          }
          className="input-field block w-full rounded-xs px-3 text-base h-11"
        >
          {WRITING_STYLES.map((style) => (
            <option key={style.value} value={style.value}>
              {style.label}: {style.description}
            </option>
          ))}
        </select>
      </div>

      {/* Tone keywords */}
      <div>
        <p className="mb-2 font-semibold">
          Pick up to {MAX_TONE_KEYWORDS} words for how you sound{' '}
          <span className="font-normal text-muted-foreground">
            ({formData.toneKeywords.length} picked)
          </span>
        </p>
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Tone keywords"
        >
          {TONE_KEYWORDS.map((keyword) => {
            const selected = formData.toneKeywords.includes(keyword.value)
            const disabled =
              !selected && formData.toneKeywords.length >= MAX_TONE_KEYWORDS

            return (
              <button
                key={keyword.value}
                type="button"
                onClick={() => toggleTone(keyword.value)}
                disabled={disabled}
                aria-pressed={selected}
                className={`min-h-11 rounded-xs border px-3 font-medium md:min-h-9 ${
                  selected
                    ? 'border-foreground bg-primary text-primary-foreground'
                    : 'border-input bg-card enabled:hover:border-foreground disabled:text-muted-foreground'
                }`}
              >
                {keyword.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Sample writing */}
      <div>
        <label
          htmlFor="onboarding-sample"
          className="block mb-1 font-semibold"
        >
          Paste a sample of your writing
          <span className="text-muted-foreground font-normal"> (optional)</span>
        </label>
        <p className="mb-2 text-sm text-muted-foreground">A paragraph or two is enough.</p>
        <textarea
          name="onboarding-sample"
          autoComplete="off"
          id="onboarding-sample"
          value={formData.sampleWriting}
          onChange={(e) => updateField('sampleWriting', e.target.value)}
          rows={4}
          placeholder="Something you’ve already published…"
          className="input-field block w-full rounded-xs px-3 text-base py-2.5"
        />
      </div>
    </div>
  )

  const renderFirstGeneration = () => (
    <div className="space-y-6">
      <div>
        <h1 className="text-section-title">What do you want to write first?</h1>
        <p className="mt-2 text-lg">We’ll fill in the next screen for you.</p>
      </div>

      <fieldset>
        <legend className="sr-only">Content type</legend>
        <div className="divide-y divide-border border-y border-border">
          {FIRST_CONTENT_OPTIONS.map((option) => (
            <label
              key={option.value}
              className="flex cursor-pointer items-start gap-3 py-4 hover:bg-accent"
            >
              <input
                type="radio"
                name="onboarding-content-type"
                value={option.value}
                checked={formData.firstContentType === option.value}
                onChange={() => selectContentType(option.value)}
                className="mt-1 size-5 shrink-0 accent-foreground"
              />
              <span>
                <span className="text-lg font-bold">{option.label}</span>
                <span className="block text-muted-foreground">{option.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {/* Topic suggestion */}
      <div>
        <label
          htmlFor="onboarding-topic"
          className="block mb-1 font-semibold"
        >
          A topic to start with
        </label>
        <input
          name="onboarding-topic"
          autoComplete="off"
          id="onboarding-topic"
          type="text"
          value={formData.topicSuggestion}
          onChange={(e) => updateField('topicSuggestion', e.target.value)}
          className="input-field block w-full rounded-xs px-3 text-base h-11"
        />
      </div>
    </div>
  )

  const renderDone = () => (
    <div className="space-y-8">
      <div>
        <h1 className="text-section-title">
          You’re set{formData.name ? `, ${formData.name}` : ''}
        </h1>
        <p className="mt-2 text-lg">
          A good first run is a small batch, using the topic you just picked.
        </p>

        {saveError && (
          <div
            role="alert"
            className="mt-5 border-l-4 border-destructive bg-destructive-muted p-4 text-destructive"
          >
            <p className="font-semibold">Your brand voice didn’t save</p>
            <p className="mt-1">{saveError}</p>
            <div className="mt-2 flex items-center gap-5">
              <button
                type="button"
                className="label-link"
                onClick={async () => {
                  setSaveError(null)
                  const ok = await saveBrandProfile()
                  if (ok) markOnboardingComplete()
                }}
              >
                Try again
              </button>
              <button
                type="button"
                className="label-link"
                onClick={() => {
                  setSaveError(null)
                  markOnboardingComplete()
                }}
              >
                Skip it for now
              </button>
            </div>
          </div>
        )}
      </div>

      <div>
        <Link
          href={buildActivationHref()}
          className="cta-primary h-12 rounded-xs px-7 text-base"
          data-autofocus="true"
        >
          Start my first batch
        </Link>
        <p className="mt-5 flex flex-wrap gap-x-6">
          <Link href="/brand" className="label-link">
            Look over my brand voice
          </Link>
          <Link href="/tools" className="label-link">
            Browse the tools
          </Link>
        </p>
      </div>
    </div>
  )

  const STEP_RENDERERS = [
    renderWelcome,
    renderBrandVoice,
    renderFirstGeneration,
    renderDone,
  ]

  /* -------------------------------------------------------------------------- */
  /*  Progress indicator                                                         */
  /* -------------------------------------------------------------------------- */

  const progressSection = (
    <nav aria-label="Onboarding progress" className="mb-6">
      <ol className="flex flex-wrap gap-x-1">
        {ONBOARDING_STEPS.map((s, i) => {
          const isComplete = i < step
          const isCurrent = i === step
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => goTo(i)}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`${s.title}${isComplete ? ' (completed)' : ''}${isCurrent ? ' (current)' : ''}`}
                className={`min-h-11 rounded-xs px-3 text-[0.9375rem] font-semibold md:min-h-9 ${
                  isCurrent ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
                }`}
              >
                {i + 1} {s.title}
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )

  /* -------------------------------------------------------------------------- */
  /*  Navigation bar                                                             */
  /* -------------------------------------------------------------------------- */

  const isFirstStep = step === 0
  const isLastStep = step === totalSteps - 1

  const isFinishStep = step === totalSteps - 2
  const navigationSection = isLastStep ? null : (
    <div className="mt-6 flex items-center justify-between gap-4">
      {isFirstStep ? (
        <span />
      ) : (
        <button type="button" onClick={prev} className="label-link" aria-label="Previous step">
          Back
        </button>
      )}

      <div className="flex items-center gap-5">
        <button type="button" onClick={next} className="label-link">
          Skip
        </button>
        <button
          type="button"
          onClick={async () => {
            // Moving to the final step saves and marks onboarding complete.
            if (isFinishStep) await handleFinish()
            next()
          }}
          disabled={saving}
          className="cta-primary h-12 rounded-xs px-7 text-base"
          aria-label={isFinishStep ? 'Finish setup' : 'Next step'}
        >
          {saving ? 'Saving…' : isFinishStep ? 'Finish setup' : 'Next'}
        </button>
      </div>
    </div>
  )

  /* -------------------------------------------------------------------------- */
  /*  Render                                                                     */
  /* -------------------------------------------------------------------------- */

  return (
    <div className="mx-auto w-full max-w-2xl">
      {progressSection}

      <div
        ref={stepContainerRef}
        className="sheet p-6 sm:p-10"
        role="region"
        aria-live="polite"
        aria-label={`Step ${step + 1}: ${ONBOARDING_STEPS[step]?.title}`}
      >
        <div key={step}>{STEP_RENDERERS[step]?.()}</div>
      </div>

      {navigationSection}
    </div>
  )
}

export default function OnboardingWizard(props: OnboardingWizardProps) {
  return useOnboardingWizardView(props)
}
