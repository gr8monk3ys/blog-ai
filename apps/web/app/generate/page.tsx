import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getClerkUserIdOrNull } from '../../lib/clerk-auth'
import GeneratePageClient from './GeneratePageClient'

export const metadata: Metadata = {
  title: 'Generate Content',
  description:
    'Generate brand-consistent, SEO-structured blog posts in your own voice.',
}

interface GeneratePageProps {
  searchParams: Promise<{ topic?: string | string[] }>
}

export default async function GeneratePage({ searchParams }: GeneratePageProps) {
  const userId = await getClerkUserIdOrNull()
  if (!userId) {
    redirect('/sign-in')
  }
  const { topic } = await searchParams
  return <GeneratePageClient initialTopic={typeof topic === 'string' ? topic : ''} />
}
