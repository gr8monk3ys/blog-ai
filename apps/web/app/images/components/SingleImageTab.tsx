'use client'

import type { ErrorBody } from '@/types/api'
import { useState } from 'react'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'
import type { ToastOptions } from '../../../hooks/useToast'
import type { ImageResult, ImageProvider, ImageStyle, ImageQuality, ImageSize, ImageType, ImageStylesResponse } from '../../../types/images'
import StyleSelector from './StyleSelector'
import ImageCard from './ImageCard'

interface SingleImageTabProps {
  styles: ImageStylesResponse | null
  showToast: (opts: ToastOptions) => void
}

const IMAGE_TYPES: { value: ImageType; label: string }[] = [
  { value: 'featured', label: 'Featured image' },
  { value: 'social', label: 'Social media' },
  { value: 'inline', label: 'Inline illustration' },
  { value: 'thumbnail', label: 'Thumbnail' },
  { value: 'hero', label: 'Hero banner' },
]

export default function SingleImageTab({ styles, showToast }: SingleImageTabProps) {
  const [mode, setMode] = useState<'content' | 'prompt'>('prompt')
  const [prompt, setPrompt] = useState('')
  const [content, setContent] = useState('')
  const [imageType, setImageType] = useState<ImageType>('featured')
  const [provider, setProvider] = useState<ImageProvider>('openai')
  const [style, setStyle] = useState<ImageStyle>('natural')
  const [quality, setQuality] = useState<ImageQuality>('standard')
  const [size, setSize] = useState<ImageSize>('1024x1024')
  const [negativePrompt, setNegativePrompt] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<ImageResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const headers = await getDefaultHeaders()
      const body: Record<string, unknown> = {
        image_type: imageType,
        size,
        style,
        quality,
        provider,
      }

      if (mode === 'prompt') {
        body.custom_prompt = prompt
      } else {
        body.content = content
      }

      if (negativePrompt) body.negative_prompt = negativePrompt

      const res = await fetch(API_ENDPOINTS.images.generate, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as ErrorBody
        throw new Error(errData?.detail || errData?.error || `HTTP ${res.status}`)
      }

      const data = (await res.json()) as ImageResult
      setResult(data)
      showToast({ message: 'Image generated!', variant: 'success' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image generation failed.'
      setError(msg)
      showToast({ message: msg, variant: 'error' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8">
      <form onSubmit={handleGenerate} className="sheet space-y-6 p-5 sm:p-6">
        {/* Mode toggle */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setMode('prompt')}
            className={`px-4 py-2 rounded-xs text-sm font-medium transition-colors ${
              mode === 'prompt'
                ? 'bg-primary text-primary-foreground'
                : 'hover:bg-accent'
            }`}
          >
            Describe it
          </button>
          <button
            type="button"
            onClick={() => setMode('content')}
            className={`px-4 py-2 rounded-xs text-sm font-medium transition-colors ${
              mode === 'content'
                ? 'bg-primary text-primary-foreground'
                : 'hover:bg-accent'
            }`}
          >
            From a post
          </button>
        </div>

        {/* Input */}
        {mode === 'prompt' ? (
          <div>
            <label htmlFor="img-prompt" className="block mb-1.5 font-semibold">
              Image prompt
            </label>
            <textarea
              name="img-prompt"
              autoComplete="off"
              id="img-prompt"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe the image you want to generate…"
              className="input-field w-full rounded-xs px-3 text-base py-2.5"
              required
            />
          </div>
        ) : (
          <div>
            <label htmlFor="img-content" className="block mb-1.5 font-semibold">
              Content
            </label>
            <textarea
              name="img-content"
              autoComplete="off"
              id="img-content"
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Paste your blog content and we’ll generate a relevant image…"
              className="input-field w-full rounded-xs px-3 text-base py-2.5"
              required
            />
          </div>
        )}

        {/* Image type */}
        <div>
          <label htmlFor="img-type" className="block mb-1.5 font-semibold">
            Image type
          </label>
          <select
            name="img-type"
            id="img-type"
            value={imageType}
            onChange={(e) => setImageType(e.target.value as ImageType)}
            className="input-field w-full sm:w-auto rounded-xs px-3 text-base h-11"
          >
            {IMAGE_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>

        {/* Style selectors */}
        <StyleSelector
          provider={provider}
          style={style}
          quality={quality}
          size={size}
          styles={styles}
          onProviderChange={setProvider}
          onStyleChange={setStyle}
          onQualityChange={setQuality}
          onSizeChange={setSize}
        />

        {/* Negative prompt */}
        <div>
          <label htmlFor="neg-prompt" className="block mb-1.5 font-semibold">
            Negative prompt (optional)
          </label>
          <input
            name="neg-prompt"
            autoComplete="off"
            id="neg-prompt"
            type="text"
            value={negativePrompt}
            onChange={(e) => setNegativePrompt(e.target.value)}
            placeholder="Elements to exclude from the image…"
            className="input-field w-full rounded-xs px-3 text-base h-11"
          />
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={loading || (mode === 'prompt' ? !prompt.trim() : !content.trim())}
          className="cta-primary h-12 rounded-xs px-7 text-base"
        >
          {loading ? 'Generating…' : 'Make image'}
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
          <div className="max-w-md">
            <ImageCard image={result} />
          </div>
        )}
      </div>
    </div>
  )
}
