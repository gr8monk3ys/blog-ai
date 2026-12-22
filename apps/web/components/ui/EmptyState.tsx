import { cn } from '../../lib/cn'

/** What goes here, and the one thing to do about it. Set left, no icon. */
export function EmptyState({
  title,
  children,
  action,
  className,
  as: Heading = 'h2',
}: {
  title: string
  children?: React.ReactNode
  action?: React.ReactNode
  className?: string
  as?: 'h1' | 'h2' | 'h3' | 'h4'
}): React.ReactElement {
  return (
    <div className={cn('max-w-xl py-4', className)}>
      <Heading className="text-section-title">{title}</Heading>
      {children ? <div className="mt-2 text-lg text-muted-foreground">{children}</div> : null}
      {action ? <div className="mt-6 flex flex-wrap gap-3">{action}</div> : null}
    </div>
  )
}

export default EmptyState
