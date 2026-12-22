import type { SEOScore } from '../../types/seo'
import { Meter } from '../ui/Meter'

const DIMENSIONS: { label: string; key: keyof SEOScore; threshold: number }[] = [
  { label: 'Topic Coverage', key: 'topic_coverage', threshold: 60 },
  { label: 'Term Usage', key: 'term_usage', threshold: 50 },
  { label: 'Structure', key: 'structure_score', threshold: 50 },
  { label: 'Readability', key: 'readability_score', threshold: 50 },
  { label: 'Word Count', key: 'word_count_score', threshold: 50 },
]

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`

/** The draft against the pages that already rank: one figure, then its five parts. */
export default function SEOScorePanel({ score }: { score: SEOScore }) {
  return (
    <section aria-labelledby="seo-heading" className="sheet p-5 sm:p-8">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h3 id="seo-heading" className="text-card-title">
            SEO Analysis
          </h3>
          <p className={`mt-1 font-bold ${score.passed ? 'text-success' : 'text-mark'}`}>
            {score.passed ? 'Passed' : 'Needs Improvement'}
          </p>
          <p className="mt-1 text-muted-foreground">
            {plural(score.suggestions_applied, 'fix', 'fixes')} made over{' '}
            {plural(score.passes_used, 'pass', 'passes')}.
          </p>
        </div>
        <p className="shrink-0 text-5xl leading-none font-extrabold tracking-tight tabular-nums">
          {Math.round(score.overall_score)}
        </p>
      </div>

      <dl className="mt-6 space-y-3">
        {DIMENSIONS.map(({ label, key, threshold }) => {
          const value = score[key] as number
          return (
            <div key={key} className="grid grid-cols-[8.5rem_1fr_2.5rem] items-center gap-4">
              <dt className="font-medium">{label}</dt>
              <Meter
                value={value}
                fill={value >= threshold ? 'bg-foreground' : 'bg-mark'}
                className="h-2.5 bg-muted"
              />
              <dd className="text-right font-bold tabular-nums">{Math.round(value)}</dd>
            </div>
          )
        })}
      </dl>
    </section>
  )
}
