import Link from 'next/link'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { EmptyState } from '../../components/ui/EmptyState'
import { loadBlogPosts } from '../../lib/blog-index'

export const metadata = {
  title: 'Blog',
  description: 'AI content strategy, SEO workflows, and scaling content with tools.',
  alternates: { canonical: '/blog' },
}

export default async function BlogIndexPage() {
  const posts = await loadBlogPosts()

  return (
    <AppShell
      top={
        <PageTop
          title="Blog"
          lead="Notes on content strategy, search, and writing at scale without losing the voice."
        />
      }
    >
      {posts.length === 0 ? (
        // The nav leaves /blog out until there is a post (lib/blog-nav).
        <EmptyState
          title="The first articles are on their way"
          action={
            <>
              <Link href="/tools" className="cta-primary h-11 rounded-xs px-6">
                Browse the writing tools
              </Link>
              <Link href="/pricing" className="cta-secondary h-11 rounded-xs px-6">
                See the plans
              </Link>
            </>
          }
        >
          In the meantime, see what Blog AI can draft for you.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {posts.map((post) => (
            <li key={post.slug}>
              <article className="grid gap-x-10 gap-y-2 py-8 md:grid-cols-[10rem_minmax(0,1fr)]">
                <p className="text-muted-foreground md:pt-1.5">
                  <time dateTime={post.date}>{formatDisplayDate(post.date)}</time>
                </p>
                <div>
                  <h2 className="text-section-title">
                    <Link
                      href={`/blog/${post.slug}`}
                      className="decoration-mark decoration-2 underline-offset-4 hover:underline"
                    >
                      {post.title}
                    </Link>
                  </h2>
                  <p className="mt-2 max-w-prose text-lg leading-relaxed">{post.excerpt}</p>
                  {post.tags.length > 0 && (
                    <p className="mt-3 text-sm text-muted-foreground">Filed under {post.tags.join(', ')}</p>
                  )}
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  )
}

function formatDisplayDate(dateValue: string): string {
  const parsed = new Date(dateValue)
  if (Number.isNaN(parsed.getTime())) return dateValue
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}
