import SiteHeader from './SiteHeader'
import SiteFooter from './SiteFooter'
import { cn } from '../lib/cn'

/**
 * Header, main and footer as siblings, so each keeps its landmark
 * (e2e/landmarks.spec.ts). Every signed-in page uses it: a page without the
 * header is a page you can only leave with the back button.
 */
export default function AppShell({
  top,
  children,
  className,
  width = 'max-w-7xl',
  board = false,
}: {
  /** The page's <PageTop>. */
  top?: React.ReactNode
  children: React.ReactNode
  className?: string
  width?: string
  /** The work happens on this page: carry the layout board all the way down. */
  board?: boolean
}): React.ReactElement {
  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className={cn('min-h-[70vh]', board && 'board')}>
        {top}
        <div className={cn('mx-auto px-4 py-10 sm:px-6 lg:px-8', width, className)}>{children}</div>
      </main>
      <SiteFooter />
    </>
  )
}
