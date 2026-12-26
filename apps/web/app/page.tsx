import type { Metadata, Viewport } from 'next'
import HomePageClient from './HomePageClient'

export const metadata: Metadata = {
  title: {
    absolute: 'Blog AI — Drafts your editor doesn’t have to rewrite',
  },
  description:
    'Blog AI drafts SEO posts in your brand’s voice. On Pro, it learns that voice from writing you’ve already published and scores every draft against it.',
  alternates: { canonical: '/' },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f9fb' },
    { media: '(prefers-color-scheme: dark)', color: '#0e151b' },
  ],
}

export default function HomePage() {
  return <HomePageClient />
}
