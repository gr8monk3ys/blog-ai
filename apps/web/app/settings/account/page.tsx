import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getClerkUserIdOrNull } from '../../../lib/clerk-auth'
import AccountPageClient from './AccountPageClient'

export const metadata: Metadata = {
  title: 'Your account',
  description: 'Delete your Blog AI account and everything you made with it.',
}

export default async function AccountPage() {
  const userId = await getClerkUserIdOrNull()
  if (!userId) {
    redirect('/sign-in')
  }
  return <AccountPageClient />
}
