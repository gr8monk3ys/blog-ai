import { notFound } from 'next/navigation'
import AppShell from '../../../components/AppShell'
import { PageTop } from '../../../components/PageTop'
import { loadBlogPost } from '../../../lib/blog-index'
import JsonLd from '../../../components/JsonLd'
import { blogPostingJsonLd } from '../../../lib/structured-data'

interface BlogPostPageProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: BlogPostPageProps) {
  const { slug } = await params
  const post = await loadBlogPost(slug)
  if (!post) return {}

  // The layout's title template already appends "| Blog AI".
  return {
    title: post.title,
    description: post.excerpt,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: {
      type: 'article',
      title: post.title,
      description: post.excerpt,
      publishedTime: post.date,
    },
  }
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { slug } = await params
  const post = await loadBlogPost(slug)

  if (!post) {
    notFound()
  }

  return (
    <>
      <JsonLd data={blogPostingJsonLd(post)} />
      <AppShell
        width="max-w-3xl"
        top={
          <PageTop
            width="max-w-3xl"
            back={{ href: '/blog', label: 'All posts' }}
            title={post.title}
            lead={<time dateTime={post.date}>{formatDisplayDate(post.date)}</time>}
          />
        }
      >
        <article>
          <div className="prose prose-board max-w-none">{renderMarkdownBlocks(post.body)}</div>
          {post.tags.length > 0 && (
            <p className="mt-12 border-t border-border pt-6 text-sm text-muted-foreground">
              Filed under {post.tags.join(', ')}
            </p>
          )}
        </article>
      </AppShell>
    </>
  )
}

function renderMarkdownBlocks(body: string) {
  const blocks = body.split(/\n\s*\n/).flatMap((block) => block.trim() || [])

  return blocks.map((block, index) => {
    if (block.startsWith('# ')) {
      return <h2 key={index}>{block.replace(/^# /, '').trim()}</h2>
    }
    if (block.startsWith('## ')) {
      return <h3 key={index}>{block.replace(/^## /, '').trim()}</h3>
    }
    if (block.startsWith('### ')) {
      return <h4 key={index}>{block.replace(/^### /, '').trim()}</h4>
    }

    const lines = block.split('\n').flatMap((line) => line.trim() || [])
    const isList = lines.length > 1 && lines.every((line) => line.startsWith('- '))
    if (isList) {
      return (
        <ul key={index}>
          {lines.map((line, listIndex) => (
            <li key={listIndex}>{line.replace(/^- /, '')}</li>
          ))}
        </ul>
      )
    }

    return <p key={index}>{block.replace(/\n+/g, ' ')}</p>
  })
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
