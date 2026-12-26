import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getClerkUserIdOrNull } from '../../lib/clerk-auth'
import { features } from '../../lib/features'
import KnowledgePage from './KnowledgePage'

export const metadata: Metadata = {
  title: 'Knowledge Base',
  description:
    'Upload company documents (style guides, product specs) so the AI references them during blog generation.',
}

export default async function KnowledgeBaseRoute() {
  // The header hides this page's link while the feature is off; so does the URL.
  if (!features.knowledgeBase) notFound()
  const userId = await getClerkUserIdOrNull()
  if (!userId) {
    redirect('/sign-in')
  }
  return <KnowledgePage />
}
