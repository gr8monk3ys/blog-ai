import { cn } from '../../lib/cn'

export interface FilterOption<Id extends string> {
  id: Id
  label: string
  count?: number
}

/**
 * One choice out of a short list, as words on a line: the chosen one is set
 * in black. It wraps on a phone, so nothing hides behind a sideways scroll.
 */
export function FilterBar<Id extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** Names the group for a screen reader. */
  label: string
  options: FilterOption<Id>[]
  value: Id
  onChange: (id: Id) => void
  className?: string
}): React.ReactElement {
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap gap-x-1 gap-y-1', className)}>
      {options.map((option) => {
        const selected = option.id === value
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.id)}
            className={cn(
              'inline-flex min-h-11 items-baseline gap-1.5 rounded-xs px-3 py-2 text-[0.9375rem] font-semibold md:min-h-9 md:py-1.5',
              selected ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'
            )}
          >
            {option.label}
            {option.count !== undefined ? (
              <span className={cn('text-sm font-normal tabular-nums', !selected && 'text-muted-foreground')}>
                {option.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

export default FilterBar
