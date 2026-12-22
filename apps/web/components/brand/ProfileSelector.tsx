'use client'

import React, { memo, useEffect, useState } from 'react'
import Link from 'next/link'
import type { BrandProfile } from '../../types/brand'
import { fetchBrandProfiles, PROFILES_UNAVAILABLE } from '../../lib/brand-profiles'

interface ProfileSelectorProps {
  profileId: string
  onProfileIdChange: (value: string) => void
  onLoad: (profileId: string) => void
}

function ProfileSelectorComponent({
  profileId,
  onProfileIdChange,
  onLoad,
}: ProfileSelectorProps) {
  const [profiles, setProfiles] = useState<BrandProfile[]>([])
  const [loadingProfiles, setLoadingProfiles] = useState(true)
  const [failed, setFailed] = useState(false)

  const applyProfileResult = (loadedProfiles: BrandProfile[]) => {
    setProfiles(loadedProfiles)
    if (!profileId && loadedProfiles.length > 0) {
      const defaultProfile =
        loadedProfiles.find((p: BrandProfile) => p.isDefault) || loadedProfiles[0]
      if (defaultProfile?.id) {
        onProfileIdChange(defaultProfile.id)
        onLoad(defaultProfile.id)
      }
    }
    setLoadingProfiles(false)
  }

  useEffect(() => {
    let mounted = true

    const initializeProfiles = async () => {
      try {
        const loadedProfiles = await fetchBrandProfiles({ activeOnly: true })
        if (mounted) applyProfileResult(loadedProfiles)
      } catch {
        if (!mounted) return
        setFailed(true)
        setLoadingProfiles(false)
      }
    }

    initializeProfiles()

    return () => {
      mounted = false
    }

    // Mount-only load with a `mounted` guard; deps intentionally empty.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="max-w-md">
      <label htmlFor="voice-profile" className="mb-1 block font-semibold">
        Brand voice to train
      </label>
      <select
        id="voice-profile"
        name="profileId"
        value={profileId}
        onChange={(e) => {
          const id = e.target.value
          onProfileIdChange(id)
          if (id) onLoad(id)
        }}
        disabled={loadingProfiles || profiles.length === 0}
        className="input-field h-11 w-full rounded-xs px-3 text-base"
      >
        <option value="">{loadingProfiles ? 'Loading…' : 'Choose a voice'}</option>
        {profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      {failed ? (
        <p role="alert" className="mt-2 text-destructive">
          {PROFILES_UNAVAILABLE}
        </p>
      ) : (
        profiles.length === 0 &&
        !loadingProfiles && (
          <p className="mt-2">
            No brand voices yet.{' '}
            <Link href="/brand" className="font-semibold underline underline-offset-2">
              Create one
            </Link>{' '}
            to start.
          </p>
        )
      )}
    </div>
  )
}

export const ProfileSelector = memo(ProfileSelectorComponent)
export default ProfileSelector
