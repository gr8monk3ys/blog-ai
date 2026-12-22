'use client'
import { Meter } from '../ui/Meter'
import { Working } from '../ui/Working'

interface ScoreMetric {
  score: number
  level: 'excellent' | 'good' | 'fair' | 'poor'
  suggestions: string[]
}

interface ReadabilityScore extends ScoreMetric {
  flesch_kincaid_grade: number
  flesch_reading_ease: number
  average_sentence_length: number
  average_word_length: number
  complex_word_percentage: number
}

interface SEOScore extends ScoreMetric {
  keyword_density: number
  keyword_placement: Record<string, boolean>
  word_count: number
  heading_count: number
  has_meta_elements: boolean
  internal_link_potential: number
}

interface EngagementScore extends ScoreMetric {
  hook_strength: number
  cta_count: number
  emotional_word_count: number
  question_count: number
  list_count: number
  storytelling_elements: number
}

export interface ContentScoreResult {
  overall_score: number
  overall_level: 'excellent' | 'good' | 'fair' | 'poor'
  readability: ReadabilityScore
  seo: SEOScore
  engagement: EngagementScore
  summary: string
  top_improvements: string[]
}

interface ContentScoreProps {
  scores: ContentScoreResult
  isLoading?: boolean
  showDetails?: boolean
}

const FILL: Record<string, string> = {
  excellent: 'bg-success',
  good: 'bg-foreground',
  fair: 'bg-foreground',
  poor: 'bg-mark',
}

/** One part of the score: the figure, its bar, and what to change to raise it. */
function ScoreRow({
  title,
  score,
  level,
  metrics,
  suggestions,
  open,
}: {
  title: string
  score: number
  level: string
  metrics: { label: string; value: string | number }[]
  suggestions: string[]
  open: boolean
}) {
  const row = (
    <span className="grid flex-1 grid-cols-[7rem_1fr_2.5rem] items-center gap-4">
      <span className="font-semibold">{title}</span>
      <Meter value={score} fill={FILL[level]} className="h-2.5 bg-muted" />
      <span className="text-right font-bold tabular-nums">{Math.round(score)}</span>
    </span>
  )
  if (!open) return <li className="flex py-2">{row}</li>
  return (
    <li className="border-t border-border">
      <details>
        <summary className="flex cursor-pointer items-center gap-3 py-3 marker:content-none">{row}</summary>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 pb-3 text-muted-foreground">
          {metrics.map((metric) => (
            <div key={metric.label} className="flex gap-1.5">
              <dt>{metric.label}</dt>
              <dd className="font-semibold text-foreground">{metric.value}</dd>
            </div>
          ))}
        </dl>
        {suggestions.length > 0 && (
          <ul className="list-disc space-y-1 pb-4 pl-5">
            {suggestions.map((suggestion) => (
              <li key={suggestion}>{suggestion}</li>
            ))}
          </ul>
        )}
      </details>
    </li>
  )
}

const round = (value: number): number => Math.round(value * 10) / 10

export default function ContentScore({
  scores,
  isLoading = false,
  showDetails = true,
}: ContentScoreProps) {
  if (isLoading) return <Working label="Reading it back…" />

  const { readability, seo, engagement } = scores
  const parts = [
    {
      title: 'Readability',
      ...readability,
      metrics: [
        { label: 'School grade', value: round(readability.flesch_kincaid_grade) },
        { label: 'Reading ease', value: round(readability.flesch_reading_ease) },
        { label: 'Words a sentence', value: round(readability.average_sentence_length) },
        { label: 'Long words', value: `${round(readability.complex_word_percentage)}%` },
      ],
    },
    {
      title: 'SEO',
      ...seo,
      metrics: [
        { label: 'Words', value: seo.word_count },
        { label: 'Headings', value: seo.heading_count },
        { label: 'Keyword density', value: `${round(seo.keyword_density)}%` },
        { label: 'Keyword in title', value: seo.keyword_placement?.in_title ? 'Yes' : 'No' },
        {
          label: 'Keyword in first paragraph',
          value: seo.keyword_placement?.in_first_paragraph ? 'Yes' : 'No',
        },
      ],
    },
    {
      title: 'Engagement',
      ...engagement,
      metrics: [
        { label: 'Opening', value: `${round(engagement.hook_strength)}%` },
        { label: 'Calls to action', value: engagement.cta_count },
        { label: 'Emotive words', value: engagement.emotional_word_count },
        { label: 'Questions', value: engagement.question_count },
        { label: 'Lists', value: engagement.list_count },
      ],
    },
  ]

  return (
    <section aria-label="Content score" className="sheet p-5 sm:p-6">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h3 className="text-card-title">How it reads</h3>
          <p className="mt-1 max-w-[52ch] text-muted-foreground">{scores.summary}</p>
        </div>
        <p className="shrink-0 text-5xl leading-none font-extrabold tracking-tight tabular-nums">
          {Math.round(scores.overall_score)}
          <span className="text-lg font-semibold text-muted-foreground">/100</span>
        </p>
      </div>

      <ul className="mt-5">
        {parts.map((part) => (
          <ScoreRow
            key={part.title}
            title={part.title}
            score={part.score}
            level={part.level}
            metrics={part.metrics}
            suggestions={part.suggestions}
            open={showDetails}
          />
        ))}
      </ul>

      {scores.top_improvements?.length > 0 && (
        <div className="mt-4 border-t-2 border-mark pt-3">
          <p className="font-bold">Fix first</p>
          <ul className="mt-1 space-y-1">
            {scores.top_improvements.map((improvement) => (
              <li key={improvement}>{improvement}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
