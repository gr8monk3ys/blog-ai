import { cn } from '../../lib/cn'

// Line lengths of a paragraph, so the wait looks like the thing being made.
const LINES = ['72%', '100%', '96%', '100%', '58%', '0', '100%', '92%', '98%', '40%']

/** Text not written yet, drawn as the grey bars of a layout. */
export function GreekedText(): React.ReactElement {
  return (
    <div aria-hidden="true" className="mt-6 animate-pulse space-y-3">
      {LINES.map((width, line) => (
        <div key={line} className="h-2.5 bg-grid" style={{ width }} />
      ))}
    </div>
  )
}

/** A sheet with its text still greeked in, shown while a draft is written. */
export function Working({
  label,
  className,
}: {
  label: string
  className?: string
}): React.ReactElement {
  return (
    <div role="status" className={cn('sheet p-6 sm:p-10', className)}>
      <p className="text-card-title">{label}</p>
      <GreekedText />
    </div>
  )
}

export default Working
