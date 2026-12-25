'use client'

import { useState, useId } from 'react'
import ContentGenerator from '../../components/ContentGenerator'
import ExportMenu from '../../components/ExportMenu'
import SEOScorePanel from '../../components/seo/SEOScorePanel'
import FactCheckPanel from '../../components/fact-check/FactCheckPanel'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { Working } from '../../components/ui/Working'
import type { ContentGenerationResponse, BlogContent } from '../../types/content'

function blogContentToPlainText(content: BlogContent): string {
  const lines: string[] = [content.title, '', content.description, '']
  for (const section of content.sections) {
    lines.push(`## ${section.title}`, '')
    for (const subtopic of section.subtopics) {
      if (subtopic.title) {
        lines.push(`### ${subtopic.title}`, '')
      }
      lines.push(subtopic.content, '')
    }
  }
  return lines.join('\n').trim()
}

interface GeneratePageClientProps {
  /** Fills in the topic when another page links here with one (?topic=). */
  initialTopic?: string
}

export default function GeneratePageClient({ initialTopic }: GeneratePageClientProps) {
  const conversationId = useId()
  const [content, setContent] = useState<ContentGenerationResponse | null>(null)
  const [loading, setLoading] = useState(false)

  const blogContent =
    content && content.success && content.type === 'blog' ? content.content : null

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
        />
      </div>

      {loading && <Working className="mt-10" label="Writing your blog post…" />}

      {!loading && blogContent && (
        <div className="mt-12 space-y-10">
          <article className="sheet crop-marks">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3 sm:px-10">
              <p className="font-bold">Your draft</p>
              <ExportMenu
                content={{
                  title: blogContent.title,
                  content: blogContentToPlainText(blogContent),
                  type: 'blog',
                  metadata: {
                    date: blogContent.date,
                    description: blogContent.description,
                    tags: blogContent.tags,
                  },
                }}
              />
            </div>
            <div className="px-5 py-8 sm:px-10 sm:py-12">
              <h2 className="text-page-title">{blogContent.title}</h2>
              {blogContent.description && (
                <p className="mt-4 max-w-[60ch] text-xl leading-snug">{blogContent.description}</p>
              )}
              {blogContent.tags.length > 0 && (
                <p className="mt-4 text-muted-foreground">Tagged {blogContent.tags.join(', ')}</p>
              )}
              {blogContent.sections.map((section, sectionIdx) => (
                <section key={sectionIdx} className="mt-10 max-w-[68ch]">
                  <h3 className="text-section-title">{section.title}</h3>
                  {section.subtopics.map((subtopic, subtopicIdx) => (
                    <div key={subtopicIdx} className="mt-5">
                      {subtopic.title && <h4 className="text-subsection mb-1">{subtopic.title}</h4>}
                      <p className="text-[1.0625rem] leading-relaxed">{subtopic.content}</p>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          </article>

          {blogContent.seo_score && <SEOScorePanel score={blogContent.seo_score} />}
          {blogContent.fact_check && <FactCheckPanel result={blogContent.fact_check} />}
        </div>
      )}
    </AppShell>
  )
}
