import { NextResponse } from 'next/server'
import { auth, clerkClient } from '@clerk/nextjs/server'

import { API_V1_BASE_URL } from '../../../lib/api'
import { isClerkEnabled } from '../../../lib/clerk-auth'

/**
 * Deletes the signed-in user's account. The API cancels any open subscription
 * and deletes their data first; only when that worked is the Clerk user deleted,
 * so a failure never leaves someone signed out while still being billed.
 */
export async function DELETE() {
  if (!isClerkEnabled()) {
    return NextResponse.json({ error: 'Accounts are not enabled here' }, { status: 404 })
  }

  const { userId, getToken } = await auth()
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const token = await getToken()
  const apiResponse = await fetch(`${API_V1_BASE_URL}/account`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => null)

  if (!apiResponse?.ok) {
    return NextResponse.json(
      { error: 'Your account was not deleted, and nothing was removed. Please try again.' },
      { status: 502 }
    )
  }

  try {
    const client = await clerkClient()
    await client.users.deleteUser(userId)
  } catch (error) {
    console.error('Account deletion: Clerk user delete failed:', error)
    return NextResponse.json(
      {
        error:
          'Your content and subscription are gone, but signing you out of your account failed. Please try again.',
      },
      { status: 502 }
    )
  }

  return NextResponse.json({ deleted: true })
}
