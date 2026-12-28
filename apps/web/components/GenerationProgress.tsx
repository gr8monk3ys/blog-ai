import type { SkippedStage, StageName, StageProgress } from '../types/stages'
import { cn } from '../lib/cn'
import { GreekedText } from './ui/Working'

const STAGES: Record<StageName, { label: string; doing: string }> = {
  research: { label: 'Web research', doing: 'Searching the web' },
  outline: { label: 'Outline', doing: 'Planning the outline' },
  sections: { label: 'Sections', doing: 'Writing section' },
  proofread: { label: 'Proofreading', doing: 'Proofreading part' },
  humanize: { label: 'Humanizing', doing: 'Humanizing part' },
  seo: { label: 'SEO pass', doing: 'Comparing with the pages that rank' },
  fact_check: { label: 'Fact check', doing: 'Checking the claims' },
}

function sentence(stages: StageProgress[]): string {
  const now = stages.find((stage) => stage.status === 'started')
  if (!now) return 'Writing your blog post…'
  const count = now.total ? ` ${now.current} of ${now.total}` : ''
  return `${STAGES[now.stage].doing}${count}…`
}

function state({ status, current, total }: StageProgress): string {
  if (status === 'started') return total ? `${current} of ${total}` : 'Working'
  return { waiting: 'Waiting', done: 'Done', skipped: 'Skipped' }[status]
}

/**
 * How far the post is: a sentence that screen readers hear each time it changes,
 * and the list of stages behind it. Without stages (an API that doesn't report
 * them) it is a plain wait.
 */
export function GenerationProgress({
  stages,
  className,
}: {
  stages: StageProgress[]
  className?: string
}): React.ReactElement {
  return (
    <section aria-label="Progress" className={cn('sheet p-6 sm:p-10', className)}>
      <p role="status" className="text-card-title">
        {sentence(stages)}
      </p>
      {stages.length === 0 ? (
        <GreekedText />
      ) : (
        <ol className="mt-5 border-t border-border">
          {stages.map((stage) => (
            <li
              key={stage.stage}
              aria-current={stage.status === 'started' ? 'step' : undefined}
              className={cn(
                'border-b border-border py-3',
                stage.status === 'started' && 'border-b-2 border-b-mark font-bold',
                (stage.status === 'waiting' || stage.status === 'skipped') && 'text-muted-foreground'
              )}
            >
              <div className="flex items-baseline justify-between gap-6">
                <span>{STAGES[stage.stage].label}</span>
                <span className="shrink-0 tabular-nums">{state(stage)}</span>
              </div>
              {stage.reason && <p className="mt-1">{stage.reason}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/** Shown with a finished draft: what was asked for and isn't in it. */
export function SkippedStages({ skipped }: { skipped: SkippedStage[] }): React.ReactElement | null {
  if (skipped.length === 0) return null
  return (
    <div className="notice">
      <p className="font-bold">This draft went without:</p>
      <ul className="mt-1">
        {skipped.map(({ stage, reason }) => (
          <li key={stage}>
            {STAGES[stage].label}. {reason}
          </li>
        ))}
      </ul>
    </div>
  )
}
