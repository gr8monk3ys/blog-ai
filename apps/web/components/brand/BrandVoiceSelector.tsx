'use client'

import { Fragment, useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Listbox, Transition } from '@headlessui/react'
import { Toggle } from '../ui/Toggle'
import { ChevronUpDownIcon } from '@heroicons/react/24/outline'
import type { BrandProfile } from '../../types/brand'
import { fetchBrandProfiles, PROFILES_UNAVAILABLE } from '../../lib/brand-profiles'

interface BrandVoiceSelectorProps {
  enabled: boolean
  onEnabledChange: (enabled: boolean) => void
  selectedProfile: BrandProfile | null
  onProfileChange: (profile: BrandProfile | null) => void
}

export default function BrandVoiceSelector({
  enabled,
  onEnabledChange,
  selectedProfile,
  onProfileChange,
}: BrandVoiceSelectorProps) {
  const [profiles, setProfiles] = useState<BrandProfile[]>([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

  const beginProfileLoad = () => {
    setLoading(true)
    setFailed(false)
  }

  const applyProfileLoadResult = useCallback((loadedProfiles: BrandProfile[]) => {
    setProfiles(loadedProfiles)
    if (!selectedProfile) {
      const defaultProfile = loadedProfiles.find((p: BrandProfile) => p.isDefault)
      if (defaultProfile) {
        onProfileChange(defaultProfile)
      }
    }
    setLoading(false)
  }, [onProfileChange, selectedProfile])

  // Fetch profiles from API
  useEffect(() => {
    if (!enabled) return

    let mounted = true

    const initializeProfiles = async () => {
      beginProfileLoad()
      try {
        const loadedProfiles = await fetchBrandProfiles({ activeOnly: true })
        if (mounted) applyProfileLoadResult(loadedProfiles)
      } catch {
        if (!mounted) return
        setFailed(true)
        setLoading(false)
      }
    }

    initializeProfiles()

    return () => {
      mounted = false
    }
  }, [applyProfileLoadResult, enabled])

  return (
    <div className="border-t border-border pt-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-semibold">Write in a brand voice</p>
          {!enabled && (
            <p className="text-muted-foreground">Match the tone and style of a saved profile.</p>
          )}
        </div>
        <Toggle checked={enabled} onChange={onEnabledChange} aria-label="Write in a brand voice" />
      </div>

      {enabled && (
        <div className="mt-4">
          <Listbox value={selectedProfile} onChange={onProfileChange}>
            <div className="relative">
              <Listbox.Label className="block font-semibold">Profile</Listbox.Label>
              <Listbox.Button className="input-field relative mt-2 h-11 w-full rounded-xs pr-10 pl-3 text-left">
                <span className="block truncate">{selectedProfile?.name || 'Choose a profile'}</span>
                <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2">
                  <ChevronUpDownIcon aria-hidden="true" className="size-5" />
                </span>
              </Listbox.Button>
              <Transition
                as={Fragment}
                leave="transition ease-in duration-100"
                leaveFrom="opacity-100"
                leaveTo="opacity-0"
              >
                <Listbox.Options className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-xs border-2 border-foreground bg-card">
                  {loading ? (
                    <div className="px-3 py-2">Loading…</div>
                  ) : profiles.length === 0 ? (
                    <div className="px-3 py-2">
                      No profiles yet.{' '}
                      <Link href="/brand" className="underline underline-offset-4">
                        Make one
                      </Link>
                    </div>
                  ) : (
                    profiles.map((profile) => (
                      <Listbox.Option
                        key={profile.id}
                        value={profile}
                        className={({ active }) =>
                          `cursor-pointer select-none px-3 py-2.5 ${active ? 'bg-accent' : ''}`
                        }
                      >
                        {({ selected }) => (
                          <>
                            <span className={`block truncate ${selected ? 'font-bold' : ''}`}>
                              {profile.name}
                              {selected ? ' (in use)' : ''}
                            </span>
                            <span className="block truncate text-sm text-muted-foreground">
                              {profile.toneKeywords.slice(0, 3).join(', ')}
                            </span>
                          </>
                        )}
                      </Listbox.Option>
                    ))
                  )}
                </Listbox.Options>
              </Transition>
            </div>
          </Listbox>

          {failed && (
            <p role="alert" className="mt-2 text-destructive">
              {PROFILES_UNAVAILABLE}
            </p>
          )}
          {!failed && !loading && profiles.length === 0 && (
            <p className="mt-2">
              No brand voices yet.{' '}
              <Link href="/brand" className="font-semibold underline underline-offset-2">
                Create one
              </Link>{' '}
              to use here.
            </p>
          )}
          {selectedProfile && (
            <p className="mt-3 text-muted-foreground">
              A {selectedProfile.writingStyle} style that sounds {selectedProfile.toneKeywords.join(', ')}
              {selectedProfile.targetAudience ? `, for ${selectedProfile.targetAudience}` : ''}.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
