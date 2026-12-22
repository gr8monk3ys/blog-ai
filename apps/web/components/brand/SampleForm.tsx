'use client'

import React, { memo } from 'react'

interface SampleFormProps {
  title: string
  content: string
  contentType: string
  isLoading: boolean
  onTitleChange: (value: string) => void
  onContentChange: (value: string) => void
  onContentTypeChange: (value: string) => void
  onSubmit: () => void
}

function SampleFormComponent({
  title,
  content,
  contentType,
  isLoading,
  onTitleChange,
  onContentChange,
  onContentTypeChange,
  onSubmit,
}: SampleFormProps) {
  const wordCount = content.split(/\s+/).filter(Boolean).length

  return (
    <section className="sheet p-5 sm:p-6" aria-labelledby="add-sample-heading">
      <h2 id="add-sample-heading" className="text-card-title">
        Add a writing sample
      </h2>
      <div className="mt-5 space-y-5">
        <div>
          <label htmlFor="sample-content" className="mb-1 block font-semibold">
            Your writing
          </label>
          <textarea
            id="sample-content"
            name="content"
            autoComplete="off"
            aria-describedby="sample-content-hint"
            value={content}
            onChange={(e) => onContentChange(e.target.value)}
            placeholder="Paste something you’ve already published…"
            rows={8}
            className="input-field w-full rounded-xs px-3 py-2.5 text-base"
          />
          <p id="sample-content-hint" className="mt-1 text-sm text-muted-foreground">
            {content.length > 0 && content.length < 50
              ? `${50 - content.length} more characters needed.`
              : `At least 50 characters. ${wordCount} words so far.`}
          </p>
        </div>
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <div>
            <label htmlFor="sample-title" className="mb-1 block font-semibold">
              Name <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <input
              id="sample-title"
              name="title"
              autoComplete="off"
              type="text"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="Launch announcement"
              className="input-field h-11 w-full rounded-xs px-3 text-base"
            />
          </div>
          <div>
            <label htmlFor="sample-type" className="mb-1 block font-semibold">
              Kind of writing
            </label>
            <select
              id="sample-type"
              name="contentType"
              value={contentType}
              onChange={(e) => onContentTypeChange(e.target.value)}
              className="input-field h-11 w-full rounded-xs px-3 text-base"
            >
              <option value="text">General text</option>
              <option value="blog">Blog post</option>
              <option value="email">Email</option>
              <option value="social">Social media</option>
              <option value="website">Website copy</option>
            </select>
          </div>
        </div>
        <button
          type="button"
          onClick={onSubmit}
          disabled={isLoading || content.length < 50}
          className="cta-primary h-11 rounded-xs px-6"
        >
          Add sample
        </button>
      </div>
    </section>
  )
}

export const SampleForm = memo(SampleFormComponent)
export default SampleForm
