/**
 * Stages of writing a blog post, as POST /generate-blog/stream reports them
 * (apps/api/src/blog/stages.py).
 */

export type StageName =
  | 'research'
  | 'outline'
  | 'sections'
  | 'proofread'
  | 'humanize'
  | 'seo'
  | 'fact_check'

export interface StageEvent {
  stage: StageName
  status: 'started' | 'done' | 'skipped'
  /** Which part of a long stage is being worked on, out of `total`. */
  current?: number
  total?: number
  /** Why a stage was skipped, in words for the reader. */
  reason?: string
}

export type StageProgress = Omit<StageEvent, 'status'> & {
  status: StageEvent['status'] | 'waiting'
}

export interface SkippedStage {
  stage: StageName
  reason: string
}
