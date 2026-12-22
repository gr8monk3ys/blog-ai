'use client'

import React from 'react'
import type { RemixedContent, ContentFormatId } from '@/types/remix'

interface ContentRendererProps {
  result: RemixedContent
}

function ContentRendererComponent({ result }: ContentRendererProps) {
  const content = result.content as Record<string, unknown>

  switch (result.format as ContentFormatId) {
    case 'twitter_thread':
      return (
        <div className="space-y-4">
          <div>
            <p className="text-lg font-bold">{content.hook as string}</p>
          </div>
          {(content.tweets as string[])?.map((tweet, i) => (
            <div key={i} className="grid grid-cols-[1.75rem_1fr] border-t border-border pt-4">
              <span className="font-bold tabular-nums">{i + 1}</span>
              <p>{tweet}</p>
            </div>
          ))}
          <div className="border-t border-border pt-4">
            <p className="font-semibold">{content.cta as string}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(content.hashtags as string[])?.map((tag, i) => (
              <span key={i} className="text-foreground text-sm">
                #{tag}
              </span>
            ))}
          </div>
        </div>
      )

    case 'linkedin_post':
      return (
        <div className="space-y-4">
          <p className="font-medium text-lg">{content.hook as string}</p>
          <div className="whitespace-pre-wrap">{content.body as string}</div>
          <p className="font-medium text-foreground">{content.cta as string}</p>
          <div className="flex flex-wrap gap-2">
            {(content.hashtags as string[])?.map((tag, i) => (
              <span key={i} className="text-foreground text-sm">
                #{tag}
              </span>
            ))}
          </div>
        </div>
      )

    case 'email_newsletter':
      return (
        <div className="space-y-4">
          <div className="border-b border-border pb-3">
            <p className="text-sm text-muted-foreground">Subject:</p>
            <p className="font-medium">{content.subject_line as string}</p>
          </div>
          <p className="italic text-muted-foreground">{content.greeting as string}</p>
          <p>{content.intro as string}</p>
          {(content.sections as { title: string; content: string }[])?.map(
            (section, i) => (
              <div key={i}>
                <h4 className="font-medium">{section.title}</h4>
                <p className="text-foreground">{section.content}</p>
              </div>
            )
          )}
          <p className="font-medium text-foreground">{content.cta as string}</p>
          <p className="text-muted-foreground">{content.signoff as string}</p>
        </div>
      )

    default:
      return (
        <pre className="whitespace-pre-wrap text-sm bg-muted p-4 rounded-xs overflow-auto">
          {JSON.stringify(content, null, 2)}
        </pre>
      )
  }
}

export const ContentRenderer = React.memo(ContentRendererComponent)
