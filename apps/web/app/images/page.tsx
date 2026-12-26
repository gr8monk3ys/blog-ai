import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getClerkUserIdOrNull } from '../../lib/clerk-auth'
import { features } from '../../lib/features'
import ImageGenerationPage from './ImageGenerationPage'

export const metadata: Metadata = {
  title: 'AI Image Generation',
  description: 'Make images for your blog posts and social media. Included with the Pro plan.',
}

export default async function ImagesPage() {
  // The header hides this page's link while the feature is off; so does the URL.
  if (!features.imageGeneration) notFound()
  const userId = await getClerkUserIdOrNull()
  if (!userId) {
    redirect('/sign-in')
  }
  return <ImageGenerationPage />
}
