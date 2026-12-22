'use client'

import type { ImageResult } from '../../../types/images'

interface ImageCardProps {
  image: ImageResult
  label?: string
}

export default function ImageCard({ image, label }: ImageCardProps) {
  return (
    <figure className="sheet">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image.url} alt={image.prompt_used} className="aspect-square w-full bg-muted object-contain" />
      <figcaption className="border-t border-border p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className="font-semibold">{label ?? 'Your image'}</p>
          <a href={image.url} download target="_blank" rel="noreferrer" className="label-link">
            Download
          </a>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {image.size}, {image.style}, {image.quality === 'hd' ? 'HD' : image.quality}, made with{' '}
          {image.provider === 'openai' ? 'DALL-E 3' : 'Stability AI'}
        </p>
        {image.revised_prompt && (
          <p className="mt-3 text-sm">The model rewrote your prompt as: {image.revised_prompt}</p>
        )}
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold">Prompt</summary>
          <p className="mt-2 leading-relaxed">{image.prompt_used}</p>
        </details>
      </figcaption>
    </figure>
  )
}
