import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getClerkUserIdOrNull } from '../../lib/clerk-auth'
import { features } from '../../lib/features'
import SocialPageClient from './SocialPageClient'

export const metadata: Metadata = {
  title: 'Social Media Scheduling',
  description:
    'Schedule posts, manage campaigns, and track analytics across Twitter, LinkedIn, Facebook, and Instagram.',
}

export default async function SocialPage() {
  // The header hides this page's link while the feature is off; so does the URL.
  if (!features.socialPosting) notFound()
  const userId = await getClerkUserIdOrNull()
  if (!userId) {
    redirect('/sign-in')
  }
  return <SocialPageClient />
}
