'use client'

import { Switch } from '@headlessui/react'
import { cn } from '../../lib/cn'

/** On or off. Square like the rest of the board; the knob says which way it is. */
export function Toggle({
  checked,
  onChange,
  className,
  ...rest
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  className?: string
  disabled?: boolean
  id?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
}): React.ReactElement {
  return (
    <Switch
      checked={checked}
      onChange={onChange}
      className={cn(
        'inline-flex h-7 w-12 shrink-0 items-center rounded-xs border-2 border-foreground p-0.5 transition-colors disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-card',
        className
      )}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={cn(
          'block size-5 rounded-[1px] transition-transform',
          checked ? 'translate-x-5 bg-primary-foreground' : 'bg-foreground'
        )}
      />
    </Switch>
  )
}

export default Toggle
