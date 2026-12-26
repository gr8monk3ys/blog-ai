'use client'

import { useState } from 'react'
import { v4 as uuidv4 } from 'uuid'
import ContentGenerator from '../../components/ContentGenerator'
import ExportMenu from '../../components/ExportMenu'
import SEOScorePanel from '../../components/seo/SEOScorePanel'
import FactCheckPanel from '../../components/fact-check/FactCheckPanel'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { GenerationProgress, SkippedStages } from '../../components/GenerationProgress'
import { CitedText, PostSources } from '../../components/PostSources'
import { blogContentToPlainText } from '../../lib/blog-text'
import type { BlogContent, ContentGenerationResponse } from '../../types/content'
import type { StageProgress } from '../../types/stages'

interface GeneratePageClientProps {
  /** Fills in the topic when another page links here with one (?topic=). */
  initialTopic?: string
}

function Draft({ post }: { post: BlogContent }) {
  const sources = post.sources ?? []
  return (
    <article className="sheet crop-marks">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3 sm:px-10">
        <p className="font-bold">Your draft</p>
        <ExportMenu
          content={{
            title: post.title,
            content: blogContentToPlainText(post),
            type: 'blog',
            metadata: {
              date: post.date,
              description: post.description,
              tags: post.tags,
            },
          }}
        />
      </div>
      <div className="px-5 py-8 sm:px-10 sm:py-12">
        <h2 className="text-page-title">{post.title}</h2>
        {post.description && (
          <p className="mt-4 max-w-[60ch] text-xl leading-snug">{post.description}</p>
        )}
        {post.tags.length > 0 && (
          <p className="mt-4 text-muted-foreground">Tagged {post.tags.join(', ')}</p>
        )}
        {post.sections.map((section, sectionIdx) => (
          <section key={sectionIdx} className="mt-10 max-w-[68ch]">
            <h3 className="text-section-title">{section.title}</h3>
            {section.subtopics.map((subtopic, subtopicIdx) => (
              <div key={subtopicIdx} className="mt-5">
                {subtopic.title && <h4 className="text-subsection mb-1">{subtopic.title}</h4>}
                <p className="text-[1.0625rem] leading-relaxed whitespace-pre-wrap">
                  <CitedText text={subtopic.content} sources={sources} />
                </p>
              </div>
            ))}
          </section>
        ))}
        <PostSources sources={sources} />
      </div>
    </article>
  )
}

export default function GeneratePageClient({ initialTopic }: GeneratePageClientProps) {
  // Not useId: that is the same for every visitor, and the API keeps an id for whoever used it first.
  const [conversationId] = useState(() => uuidv4())
  const [content, setContent] = useState<ContentGenerationResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [stages, setStages] = useState<StageProgress[]>([])

  const blog = content && content.success && content.type === 'blog' ? content : null
  const blogContent = blog?.content

  return (
    <AppShell
      board
      width="max-w-4xl"
      top={
        <PageTop
          plain
          width="max-w-4xl"
          title="Write a blog post"
          lead="Give it a topic. It writes the whole post, with the headings and keywords in place."
        />
      }
    >
      <div className="sheet p-5 sm:p-8">
        <ContentGenerator
          conversationId={conversationId}
          initialTopic={initialTopic}
          setContent={setContent}
          setLoading={setLoading}
          loading={loading}
          onProgress={setStages}
        />
      </div>

      {loading && <GenerationProgress className="mt-10" stages={stages} />}

      {!loading && blog && blogContent && (
        <div className="mt-12 space-y-10">
          <SkippedStages skipped={blog.skipped_stages ?? []} />
          <Draft post={blogContent} />

          {blogContent.seo_score && <SEOScorePanel score={blogContent.seo_score} />}
          {blogContent.fact_check && <FactCheckPanel result={blogContent.fact_check} />}
        </div>
      )}
    </AppShell>
  )
}
