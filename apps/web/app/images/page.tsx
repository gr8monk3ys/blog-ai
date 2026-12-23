import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getClerkUserIdOrNull } from '../../lib/clerk-auth'
import ImageGenerationPage from './ImageGenerationPage'

export const metadata: Metadata = {
  title: 'AI Image Generation',
  description:
    'Generate images for your blog posts and social media using AI. Powered by OpenAI and Stability AI.',
}

export default async function ImagesPage() {
  const userId = await getClerkUserIdOrNull()
  if (!userId) {
    redirect('/sign-in')
  }
  return <ImageGenerationPage />
}
