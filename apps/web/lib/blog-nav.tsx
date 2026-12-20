'use client'

import { createContext, useContext, type ReactNode } from 'react'

// Defaults to showing the link, so a header rendered outside the root layout
// (tests, error pages) behaves as it always has.
const BlogNavContext = createContext(true)

/**
 * Whether the header and footer link to /blog. The root layout sets it from
 * hasPublishedBlogPosts(): an empty blog is not worth a visitor's click.
 */
export function BlogNavProvider({
  showBlog,
  children,
}: {
  showBlog: boolean
  children: ReactNode
}): ReactNode {
  return <BlogNavContext.Provider value={showBlog}>{children}</BlogNavContext.Provider>
}

export function useShowBlogInNav(): boolean {
  return useContext(BlogNavContext)
}
