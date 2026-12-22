'use client'

import type { ImageProvider, ImageStyle, ImageQuality, ImageSize, ImageStylesResponse } from '../../../types/images'

interface StyleSelectorProps {
  provider: ImageProvider
  style: ImageStyle
  quality: ImageQuality
  size: ImageSize
  styles: ImageStylesResponse | null
  onProviderChange: (v: ImageProvider) => void
  onStyleChange: (v: ImageStyle) => void
  onQualityChange: (v: ImageQuality) => void
  onSizeChange: (v: ImageSize) => void
}

const DEFAULT_SIZES: ImageSize[] = ['1024x1024', '1792x1024', '1024x1792']

export default function StyleSelector({
  provider,
  style,
  quality,
  size,
  styles,
  onProviderChange,
  onStyleChange,
  onQualityChange,
  onSizeChange,
}: StyleSelectorProps) {
  const providers = styles?.providers || ['openai', 'stability']
  const sizes = styles?.sizes?.[provider] || DEFAULT_SIZES
  const qualities: ImageQuality[] = styles?.qualities || ['standard', 'hd']

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor="image-style-provider" className="block mb-1 font-semibold">Provider</label>
        <select id="image-style-provider"
          name="provider"
          value={provider}
          onChange={(e) => onProviderChange(e.target.value as ImageProvider)}
          className="input-field w-full rounded-xs px-3 text-base h-11"
        >
          {providers.map((p) => (
            <option key={p} value={p} className="capitalize">{p === 'openai' ? 'DALL-E 3' : 'Stability AI'}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="image-style-style" className="block mb-1 font-semibold">Style</label>
        <select id="image-style-style"
          name="style"
          value={style}
          onChange={(e) => onStyleChange(e.target.value as ImageStyle)}
          className="input-field w-full rounded-xs px-3 text-base h-11"
        >
          <option value="natural">Natural</option>
          <option value="vivid">Vivid</option>
        </select>
      </div>

      <div>
        <label htmlFor="image-style-quality" className="block mb-1 font-semibold">Quality</label>
        <select id="image-style-quality"
          name="quality"
          value={quality}
          onChange={(e) => onQualityChange(e.target.value as ImageQuality)}
          className="input-field w-full rounded-xs px-3 text-base h-11"
        >
          {qualities.map((q) => (
            <option key={q} value={q} className="capitalize">{q === 'hd' ? 'HD' : 'Standard'}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="image-style-size" className="block mb-1 font-semibold">Size</label>
        <select id="image-style-size"
          name="size"
          value={size}
          onChange={(e) => onSizeChange(e.target.value as ImageSize)}
          className="input-field w-full rounded-xs px-3 text-base h-11"
        >
          {sizes.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>
    </div>
  )
}
