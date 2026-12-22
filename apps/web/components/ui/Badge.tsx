import type { HTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

// A tag for one status or count, not decoration. `default` is filled black;
// status tags are the signal colours on their -muted wash. See DESIGN.md →
// Components → Tags.
export type BadgeVariant =
  | 'default'
  | 'secondary'
  | 'outline'
  | 'destructive'
  | 'success'
  | 'warning'
  | 'info'

const VARIANT: Record<BadgeVariant, string> = {
  default: 'border-transparent bg-primary text-primary-foreground',
  secondary: 'border-border bg-card text-foreground',
  outline: 'border-border bg-card text-foreground',
  destructive: 'border-transparent bg-destructive-muted text-destructive',
  success: 'border-transparent bg-success-muted text-success',
  warning: 'border-transparent bg-warning-muted text-warning',
  info: 'border-transparent bg-info-muted text-info',
}

export function badgeVariants({
  variant = 'default',
  className,
}: { variant?: BadgeVariant; className?: string } = {}): string {
  return cn(
    'inline-flex items-center rounded-xs border px-2 py-0.5 text-sm font-semibold transition-colors',
    VARIANT[variant],
    className
  )
}

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={badgeVariants({ variant, className })} {...props} />
}

export default Badge
