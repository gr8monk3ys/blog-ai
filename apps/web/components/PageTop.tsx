import Link from 'next/link'
import { cn } from '../lib/cn'

/**
 * The top of every page: the layout board with the page's title on it.
 * `children` sit under the lead (a search field, tabs, a primary action).
 */
export function PageTop({
  title,
  lead,
  back,
  actions,
  children,
  width = 'max-w-7xl',
  plain = false,
}: {
  title: React.ReactNode
  lead?: React.ReactNode
  back?: { href: string; label: string }
  /** Buttons at the right of the title on a wide screen, under it on a phone. */
  actions?: React.ReactNode
  children?: React.ReactNode
  /** Match the width of the content below. */
  width?: string
  /** On a page that is board all the way down, drop the edge under the title. */
  plain?: boolean
}): React.ReactElement {
  return (
    <div className={plain ? undefined : 'board border-b border-grid'}>
      <div className={cn('mx-auto px-4 pt-10 sm:px-6 sm:pt-12 lg:px-8', plain ? 'pb-0' : 'pb-10', width)}>
        {back ? (
          <Link href={back.href} className="label-link mb-3 text-sm">
            {back.label}
          </Link>
        ) : null}
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <h1 className="text-page-title">{title}</h1>
            {lead ? <p className="mt-3 max-w-[60ch] text-lg leading-snug">{lead}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap gap-3">{actions}</div> : null}
        </div>
        {children}
      </div>
    </div>
  )
}

export default PageTop
