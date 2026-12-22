'use client'

import React from 'react'

interface SourceContentFormProps {
  sourceTitle: string
  sourceContent: string
  isAnalyzing: boolean
  onTitleChange: (title: string) => void
  onContentChange: (content: string) => void
  onAnalyze: () => void
  /** Settings that belong to the same sheet, under the text. */
  children?: React.ReactNode
}

function SourceContentFormComponent({
  sourceTitle,
  sourceContent,
  isAnalyzing,
  onTitleChange,
  onContentChange,
  onAnalyze,
  children,
}: SourceContentFormProps) {
  const wordCount = sourceContent.split(/\s+/).filter(Boolean).length

  return (
    <section className="sheet p-5 sm:p-6" aria-label="Original post">
      <div className="space-y-5">
        <div>
          <label htmlFor="remix-source-title" className="block mb-1 font-semibold">
            Title
          </label>
          <input id="remix-source-title"
            name="sourceTitle"
            autoComplete="off"
            type="text"
            value={sourceTitle}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="Optional"
            className="input-field w-full rounded-xs px-3 text-base h-11"
          />
        </div>

        <div>
          <label htmlFor="remix-source-content-body" className="block mb-1 font-semibold">
            Original post
          </label>
          <textarea id="remix-source-content-body"
            name="sourceContent"
            autoComplete="off"
            value={sourceContent}
            onChange={(e) => onContentChange(e.target.value)}
            placeholder="Paste it here…"
            rows={12}
            className="input-field w-full rounded-xs px-3 text-base py-2.5"
          />
          <p className="text-sm text-muted-foreground mt-1">{wordCount} words</p>
        </div>

        {children}

        <button
          type="button"
          onClick={onAnalyze}
          disabled={isAnalyzing || !sourceContent.trim()}
          className="cta-secondary h-11 rounded-xs px-5"
        >
          {isAnalyzing ? 'Reading…' : 'Suggest formats for it'}
        </button>
      </div>
    </section>
  )
}

export const SourceContentForm = React.memo(SourceContentFormComponent)
