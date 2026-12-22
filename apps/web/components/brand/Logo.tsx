import type { SVGProps } from 'react'
import { cn } from '../../lib/cn'

/**
 * The paragraph mark: a square plate with a pilcrow (¶) cut out of it, the
 * sign an editor leaves where a new paragraph begins. It is the favicon and
 * the app icon; beside text the name is the typeset `<Wordmark>` instead.
 *
 * One path, `fill-rule="evenodd"`: the plate is the first subpath and the
 * pilcrow the second, so the ¶ is a true hole and whatever the mark sits on
 * shows through. It is drawn in the red pencil, `hsl(var(--mark))`.
 * `scripts/generate-brand.mjs` carries the same path for the static assets;
 * `tests/brand/brand-assets.test.ts` keeps the two equal.
 */
export const MARK_PATH =
  'M0 0H24V24H0ZM9.6 3.2H18.8V5.6H16.8V20.8H14.4V5.6H12.6V20.8H10.2V13.8H9.6C6.7 13.8 4.4 11.4 4.4 8.5C4.4 5.6 6.7 3.2 9.6 3.2Z'

export interface LogoMarkProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  /** Rendered width and height in px. A `size-*` class on `className` overrides it. */
  size?: number
  /** An accessible name. Without one the mark is decorative (`aria-hidden`). */
  title?: string
  className?: string
}

export function LogoMark({ size = 24, title, className, ...rest }: LogoMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      className={cn('shrink-0', className)}
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      <path fill="hsl(var(--mark))" fillRule="evenodd" d={MARK_PATH} />
    </svg>
  )
}
