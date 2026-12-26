import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getClerkUserIdOrNull } from '../../lib/clerk-auth'
import ImageGenerationPage from './ImageGenerationPage'

export const metadata: Metadata = {
  title: 'AI Image Generation',
  description: 'Make images for your blog posts and social media. Included with the Pro plan.',
}

export default async function ImagesPage() {
  const userId = await getClerkUserIdOrNull()
  if (!userId) {
    redirect('/sign-in')
  }
  return <ImageGenerationPage />
}
