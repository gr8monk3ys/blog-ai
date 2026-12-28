'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bars3Icon, XMarkIcon, SunIcon, MoonIcon, ComputerDesktopIcon, Cog6ToothIcon } from '@heroicons/react/24/outline'
import { useTheme } from '../hooks/useTheme'
import { SignedIn, SignedOut, UserButton, UserButtonLink, UserButtonMenuItems } from '../lib/clerk-ui'
import { Wordmark } from './brand/Wordmark'
import { useShowBlogInNav } from '../lib/blog-nav'
import { features } from '../lib/features'

interface NavLink {
  href: string
  label: string
  authRequired: boolean
  /** When set, the link only appears while this feature (lib/features.ts) is on. */
  feature?: 'imageGeneration' | 'socialPosting' | 'knowledgeBase'
}

// Pages whose feature is off say so to anyone who follows the link, so the
// link is not offered at all until the deployment can serve the page.
const navLinks: NavLink[] = [
  { href: '/pricing', label: 'Pricing', authRequired: false },
  { href: '/blog', label: 'Blog', authRequired: false },
  { href: '/generate', label: 'Generate', authRequired: true },
  { href: '/bulk', label: 'Bulk', authRequired: true },
  { href: '/brand', label: 'Brand Voice', authRequired: true },
  { href: '/tools', label: 'Tools', authRequired: true },
  { href: '/templates', label: 'Templates', authRequired: true },
  { href: '/images', label: 'Images', authRequired: true, feature: 'imageGeneration' },
  { href: '/social', label: 'Social', authRequired: true, feature: 'socialPosting' },
  { href: '/knowledge', label: 'Knowledge Base', authRequired: true, feature: 'knowledgeBase' },
  { href: '/history', label: 'History', authRequired: true },
  // No Team link: /team says workspaces aren't available yet (the API's
  // organization service has no storage behind it).
]


const THEME_CYCLE = ['light', 'dark', 'system'] as const

/**
 * The header (DESIGN.md → Components → Navigation): a white sheet over a 2px
 * black rule. The top row is the site: wordmark, public pages, theme, account.
 * The second row is the workspace, shown once there is one to work in, so
 * eleven links never have to share a line. The page you are on keeps its red
 * underline.
 */
export default function SiteHeader(): React.ReactElement {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const isClerkConfigured = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  const { theme, setTheme } = useTheme()
  const showBlog = useShowBlogInNav()
  const visibleLinks = navLinks.filter(
    (link) => (!link.feature || features[link.feature]) && (showBlog || link.href !== '/blog')
  )
  const publicLinks = visibleLinks.filter((link) => !link.authRequired)
  const authLinks = visibleLinks.filter((link) => link.authRequired)

  const pathname = usePathname()
  const isCurrent = (href: string): boolean =>
    pathname === href || (pathname?.startsWith(`${href}/`) ?? false)

  const cycleTheme = (): void => {
    const idx = THEME_CYCLE.indexOf(theme)
    const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length] as typeof THEME_CYCLE[number]
    setTheme(next)
  }

  const themeLabel = theme === 'dark' ? 'Dark mode' : theme === 'light' ? 'Light mode' : 'System theme'

  const renderNavLink = (link: NavLink): React.ReactElement => (
    <Link
      key={link.href}
      href={link.href}
      aria-current={isCurrent(link.href) ? 'page' : undefined}
      className="ink-underline py-1 text-[0.9375rem] font-medium text-foreground"
    >
      {link.label}
    </Link>
  )

  const renderMobileNavLink = (link: NavLink): React.ReactElement => (
    <li key={link.href}>
      <Link
        href={link.href}
        aria-current={isCurrent(link.href) ? 'page' : undefined}
        className="ink-underline flex min-h-12 items-center text-lg font-semibold text-foreground"
        onClick={() => setMobileMenuOpen(false)}
      >
        {link.label}
      </Link>
    </li>
  )

  const signInLink = (href: string): React.ReactElement => (
    <Link href={href} className="cta-primary h-9 rounded-xs px-4 text-sm">
      Sign In
    </Link>
  )

  const workspaceRow = (
    <div className="hidden border-t border-border md:block">
      <div className="mx-auto flex h-11 max-w-7xl items-center gap-6 px-6 lg:gap-7 lg:px-8">
        {authLinks.map(renderNavLink)}
      </div>
    </div>
  )

  return (
    <header className="header-sheet sticky top-0 z-20">
      <nav aria-label="Primary">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-6">
          <Link href="/" className="flex shrink-0 items-center py-2">
            <Wordmark />
          </Link>

          <div className="mr-auto ml-4 hidden items-center gap-7 md:flex">
            {publicLinks.map(renderNavLink)}
          </div>

          {/* Theme, then the account control. */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={cycleTheme}
              className="inline-flex size-9 items-center justify-center rounded-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={themeLabel}
              title={themeLabel}
            >
              {/* All three icons render; CSS shows the one matching
                  <html data-theme-pref> (set before first paint), so the
                  icon never flashes while the stored preference loads. */}
              <SunIcon className="theme-pref-icon size-5" data-pref="light" aria-hidden="true" />
              <MoonIcon className="theme-pref-icon size-5" data-pref="dark" aria-hidden="true" />
              <ComputerDesktopIcon
                className="theme-pref-icon size-5"
                data-pref="system"
                aria-hidden="true"
              />
            </button>
            {isClerkConfigured ? (
              <>
                <SignedIn>
                  <span className="inline-flex size-9 items-center justify-center">
                    <UserButton afterSignOutUrl="/">
                      <UserButtonMenuItems>
                        <UserButtonLink
                          label="Account and deletion"
                          labelIcon={<Cog6ToothIcon className="size-4" aria-hidden="true" />}
                          href="/settings/account"
                        />
                      </UserButtonMenuItems>
                    </UserButton>
                  </span>
                </SignedIn>
                <SignedOut>{signInLink('/sign-in')}</SignedOut>
              </>
            ) : (
              signInLink('/auth')
            )}
            <button
              type="button"
              className="inline-flex size-9 items-center justify-center rounded-xs text-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? (
                <XMarkIcon className="size-5" aria-hidden="true" />
              ) : (
                <Bars3Icon className="size-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      {isClerkConfigured ? <SignedIn>{workspaceRow}</SignedIn> : workspaceRow}

      {mobileMenuOpen && (
        <div
          id="mobile-nav"
          className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border bg-card md:hidden"
        >
          <ul className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 px-4 py-3 sm:px-6">
            {publicLinks.map(renderMobileNavLink)}
            {isClerkConfigured ? (
              <SignedIn>{authLinks.map(renderMobileNavLink)}</SignedIn>
            ) : (
              authLinks.map(renderMobileNavLink)
            )}
          </ul>
        </div>
      )}
      </nav>
    </header>
  )
}
