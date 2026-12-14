import type { Metadata } from 'next'
import HomePageClient from './HomePageClient'

export const metadata: Metadata = {
  title: {
    absolute: 'Blog AI — Posts in your brand voice, checked before you publish',
  },
  description:
    'Blog AI learns your brand voice from your own writing, drafts every post in stages with it, and scores each draft against it. Check a draft free.',
}

export default function HomePage() {
  return <HomePageClient />
}
