import { cn } from '../../lib/cn'

/** A filled bar for a share of a whole. The figure is always printed beside it. */
export function Meter({
  value,
  fill = 'bg-foreground',
  className,
}: {
  /** 0 to 100; anything outside is clamped. */
  value: number
  /** The fill's background utility. */
  fill?: string
  className?: string
}): React.ReactElement {
  return (
    <div aria-hidden="true" className={cn('h-2 w-full overflow-hidden bg-border', className)}>
      <div className={cn('h-full', fill)} style={{ width: `${Math.min(Math.max(value, 0), 100)}%` }} />
    </div>
  )
}

export default Meter
