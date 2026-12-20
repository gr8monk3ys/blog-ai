import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ThemeProvider } from '../../../hooks/useTheme'
import SiteHeader from '../../../components/SiteHeader'
import SiteFooter from '../../../components/SiteFooter'
import { BlogNavProvider } from '../../../lib/blog-nav'

const blog = vi.hoisted(() => ({ posts: [] as unknown[] }))
vi.mock('../../../lib/blog-index', () => ({ loadBlogPosts: async () => blog.posts }))

import BlogIndexPage from '../../../app/blog/page'

/**
 * Until something is published, /blog has nothing to show a visitor: the nav
 * must not send them there, and if they arrive anyway the page speaks to them,
 * not to the developer ("Add markdown files to content/blog").
 */
describe('an unpublished blog', () => {
  const renderChrome = (showBlog: boolean) =>
    render(
      <BlogNavProvider showBlog={showBlog}>
        <SiteHeader />
        <SiteFooter />
      </BlogNavProvider>,
      { wrapper: ThemeProvider }
    )

  it('is left out of the header and footer', () => {
    renderChrome(false)
    expect(screen.queryByRole('link', { name: 'Blog' })).toBeNull()
    expect(screen.getAllByRole('link', { name: 'Pricing' }).length).toBeGreaterThan(0)
  })

  it('is linked from the header and footer once it has posts', () => {
    renderChrome(true)
    expect(screen.getAllByRole('link', { name: 'Blog' })).toHaveLength(2)
  })

  it('shows visitors an empty state written for them', async () => {
    blog.posts = []
    render(await BlogIndexPage(), { wrapper: ThemeProvider })
    expect(screen.queryByText(/content\/blog/)).toBeNull()
    expect(screen.queryByText(/markdown/i)).toBeNull()
    expect(screen.getByRole('link', { name: /browse the writing tools/i })).toHaveAttribute('href', '/tools')
  })
})
