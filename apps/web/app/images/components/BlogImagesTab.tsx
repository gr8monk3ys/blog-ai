'use client'

import type { ErrorBody } from '@/types/api'
import { useState } from 'react'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'
import type { ToastOptions } from '../../../hooks/useToast'
import type { BlogImagesResult, ImageProvider, ImageStyle, ImageQuality, ImageStylesResponse } from '../../../types/images'
import StyleSelector from './StyleSelector'
import ImageCard from './ImageCard'
import { formatNumber } from '@/lib/format'

interface BlogImagesTabProps {
  styles: ImageStylesResponse | null
  showToast: (opts: ToastOptions) => void
}

export default function BlogImagesTab({ styles, showToast }: BlogImagesTabProps) {
  const [content, setContent] = useState('')
  const [title, setTitle] = useState('')
  const [keywords, setKeywords] = useState<string[]>([])
  const [keywordInput, setKeywordInput] = useState('')
  const [generateFeatured, setGenerateFeatured] = useState(true)
  const [generateSocial, setGenerateSocial] = useState(true)
  const [inlineCount, setInlineCount] = useState(0)
  const [provider, setProvider] = useState<ImageProvider>('openai')
  const [style, setStyle] = useState<ImageStyle>('natural')
  const [quality, setQuality] = useState<ImageQuality>('standard')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<BlogImagesResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  function addKeyword() {
    const kw = keywordInput.trim()
    if (kw && !keywords.includes(kw) && keywords.length < 20) {
      setKeywords((prev) => [...prev, kw])
      setKeywordInput('')
    }
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const headers = await getDefaultHeaders()
      const body: Record<string, unknown> = {
        content,
        title,
        generate_featured: generateFeatured,
        generate_social: generateSocial,
        inline_count: inlineCount,
        provider,
        style,
        quality,
      }

      if (keywords.length > 0) body.keywords = keywords

      const res = await fetch(API_ENDPOINTS.images.generateForBlog, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as ErrorBody
        throw new Error(errData?.detail || errData?.error || `HTTP ${res.status}`)
      }

      const data = (await res.json()) as BlogImagesResult
      setResult(data)
      showToast({ message: `Generated ${data.total_generated} image${data.total_generated !== 1 ? 's' : ''}!`, variant: 'success' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Blog image generation failed.'
      setError(msg)
      showToast({ message: msg, variant: 'error' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8">
      <form onSubmit={handleGenerate} className="sheet space-y-6 p-5 sm:p-6">
        {/* Title */}
        <div>
          <label htmlFor="blog-title" className="block mb-1.5 font-semibold">
            Blog title
          </label>
          <input
            name="blog-title"
            autoComplete="off"
            id="blog-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. 10 Ways to Improve Team Focus…"
            className="input-field w-full rounded-xs px-3 text-base h-11"
            required
          />
        </div>

        {/* Content */}
        <div>
          <label htmlFor="blog-content" className="block mb-1.5 font-semibold">
            Blog content
          </label>
          <textarea
            name="blog-content"
            autoComplete="off"
            id="blog-content"
            rows={8}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Paste your blog content (minimum 10 characters)…"
            className="input-field w-full rounded-xs px-3 text-base py-2.5"
            required
            minLength={10}
          />
          <p className="mt-1 text-sm text-muted-foreground">{formatNumber(content.length)} characters</p>
        </div>

        {/* Keywords */}
        <div>
          <label htmlFor="blog-images-keywords" className="block mb-1.5 font-semibold">
            Keywords (optional)
          </label>
          <div className="flex gap-2">
            <input id="blog-images-keywords"
              name="keywordInput"
              autoComplete="off"
              type="text"
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addKeyword() } }}
              placeholder="e.g. content strategy…"
              className="input-field flex-1 rounded-xs px-3 text-base h-11"
            />
            <button
              type="button"
              onClick={addKeyword}
              disabled={keywords.length >= 20}
              className="cta-secondary h-11 rounded-xs px-4"
            >
              Add
            </button>
          </div>
          {keywords.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {keywords.map((kw) => (
                <span
                  key={kw}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xs text-sm bg-muted text-foreground border border-border"
                >
                  {kw}
                  <button type="button" onClick={() => setKeywords(keywords.filter((k) => k !== kw))} className="text-muted-foreground hover:text-foreground">
                    &times;
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Image type toggles */}
        <div className="flex flex-wrap items-center gap-6">
          <label className="inline-flex items-center gap-2 min-h-11 cursor-pointer">
            <input
              name="generateFeatured"
              type="checkbox"
              checked={generateFeatured}
              onChange={(e) => setGenerateFeatured(e.target.checked)}
              className="size-5 accent-foreground"
            />
            Featured image
          </label>
          <label className="inline-flex items-center gap-2 min-h-11 cursor-pointer">
            <input
              name="generateSocial"
              type="checkbox"
              checked={generateSocial}
              onChange={(e) => setGenerateSocial(e.target.checked)}
              className="size-5 accent-foreground"
            />
            Social image
          </label>
          <div className="inline-flex items-center gap-2">
            <label htmlFor="inline-count" className="text-sm text-muted-foreground">Inline images:</label>
            <select
              name="inline-count"
              id="inline-count"
              value={inlineCount}
              onChange={(e) => setInlineCount(Number(e.target.value))}
              className="input-field rounded-xs px-3 text-base h-11"
            >
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Style selectors */}
        <StyleSelector
          provider={provider}
          style={style}
          quality={quality}
          size="1024x1024"
          styles={styles}
          onProviderChange={setProvider}
          onStyleChange={setStyle}
          onQualityChange={setQuality}
          onSizeChange={() => {}}
        />

        <button
          type="submit"
          disabled={loading || !title.trim() || content.length < 10}
          className="cta-primary h-12 rounded-xs px-7 text-base"
        >
          {loading ? 'Generating…' : 'Make images'}
        </button>
      </form>

      <div aria-live="polite" className="space-y-4">
        {!result && !error && (
          <div>
            <h2 className="text-card-title">{loading ? 'Making your picture' : 'Pictures go here'}</h2>
            <p className="mt-2">
              {loading ? 'This usually takes a little while.' : 'Each one comes with its prompt, so you can adjust it and try again.'}
            </p>
          </div>
        )}
        {error && (
          <div className="border-l-4 border-destructive bg-card px-4 py-3 text-destructive" role="alert">
            {error}
          </div>
        )}

        {result && (
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-foreground">
              Generated {result.total_generated} image{result.total_generated !== 1 ? 's' : ''}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {result.featured_image && <ImageCard image={result.featured_image} label="Featured" />}
              {result.social_image && <ImageCard image={result.social_image} label="Social" />}
              {result.inline_images.map((img, i) => (
                <ImageCard key={`inline-${i}`} image={img} label={`Inline ${i + 1}`} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
