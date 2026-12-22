'use client'

import type { ApiEnvelope } from '@/types/api'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { EmptyState } from '../../components/ui/EmptyState'
import BrandProfileCard from '../../components/brand/BrandProfileCard'
import BrandProfileForm, { BrandProfileFormData } from '../../components/brand/BrandProfileForm'
import type { BrandProfile } from '../../types/brand'
import { useConfirmModal } from '../../hooks/useConfirmModal'
import { getDefaultHeaders } from '../../lib/api'
import { fetchBrandProfiles, PROFILES_UNAVAILABLE } from '../../lib/brand-profiles'

function useBrandPageView() {
  const { confirm, ConfirmModalComponent } = useConfirmModal()

  const [profiles, setProfiles] = useState<BrandProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingProfile, setEditingProfile] = useState<BrandProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  // Fetch profiles from API
  useEffect(() => {
    let mounted = true

    const initializeProfiles = async () => {
      try {
        const loadedProfiles = await fetchBrandProfiles()
        if (mounted) setProfiles(loadedProfiles)
      } catch {
        if (mounted) setLoadFailed(true)
      } finally {
        if (mounted) setLoading(false)
      }
    }

    initializeProfiles()

    return () => {
      mounted = false
    }
  }, [])

  const handleCreateProfile = async (data: BrandProfileFormData) => {
    setSaving(true)
    setError(null)

    try {
      const response = await fetch('/api/brand-profiles', {
        method: 'POST',
        headers: await getDefaultHeaders(),
        body: JSON.stringify(data),
      })

      const result = (await response.json()) as ApiEnvelope<BrandProfile>

      if (!result.success) {
        throw new Error(result.error || 'Failed to create profile')
      }

      setProfiles((prev) => [result.data, ...prev])
      setShowForm(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create profile')
      throw err
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateProfile = async (data: BrandProfileFormData) => {
    if (!editingProfile) return

    setSaving(true)
    setError(null)

    try {
      const response = await fetch(`/api/brand-profiles/${editingProfile.id}`, {
        method: 'PATCH',
        headers: await getDefaultHeaders(),
        body: JSON.stringify(data),
      })

      const result = (await response.json()) as ApiEnvelope<BrandProfile>

      if (!result.success) {
        throw new Error(result.error || 'Failed to update profile')
      }

      setProfiles((prev) =>
        prev.map((p) => (p.id === editingProfile.id ? result.data : p))
      )
      setEditingProfile(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile')
      throw err
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteProfile = async (profile: BrandProfile) => {
    const confirmed = await confirm({
      title: 'Delete Brand Profile',
      message: `Are you sure you want to delete "${profile.name}"? This action cannot be undone.`,
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      variant: 'danger',
    })

    if (!confirmed) {
      return
    }

    try {
      const response = await fetch(`/api/brand-profiles/${profile.id}`, {
        method: 'DELETE',
        headers: await getDefaultHeaders(),
      })

      const result = (await response.json()) as ApiEnvelope<BrandProfile>

      if (!result.success) {
        throw new Error(result.error || 'Failed to delete profile')
      }

      setProfiles((prev) => prev.filter((p) => p.id !== profile.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete profile')
    }
  }

  const handleSetDefault = async (profile: BrandProfile) => {
    try {
      const response = await fetch(`/api/brand-profiles/${profile.id}/default`, {
        method: 'POST',
        headers: await getDefaultHeaders(),
        body: JSON.stringify({}),
      })

      const result = (await response.json()) as ApiEnvelope<BrandProfile>

      if (!result.success) {
        throw new Error(result.error || 'Failed to set default profile')
      }

      setProfiles((prev) =>
        prev.map((p) => ({
          ...p,
          isDefault: p.id === profile.id,
        }))
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set default profile')
    }
  }

  const formOpen = showForm || editingProfile !== null
  const closeForm = (): void => {
    setShowForm(false)
    setEditingProfile(null)
  }

  return (
    <AppShell
      board
      top={
        <PageTop
          plain
          title="Brand voices"
          lead="Save how your brand sounds once. Every draft can start from it, and be scored against it."
          actions={
            !formOpen && !loading && profiles.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="cta-primary h-11 rounded-xs px-6"
              >
                New voice
              </button>
            ) : undefined
          }
        >
          <nav aria-label="Brand voice tools" className="mt-5 flex flex-wrap gap-x-6">
            <Link href="/brand/train" className="label-link">
              Train a voice on your writing
            </Link>
            <Link href="/brand/score" className="label-link">
              Score a draft
            </Link>
          </nav>
        </PageTop>
      }
    >
      <ConfirmModalComponent />

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start justify-between gap-4 border-l-4 border-destructive bg-card p-4 text-destructive"
        >
          <p>{error}</p>
          <button type="button" onClick={() => setError(null)} className="label-link text-sm">
            Dismiss
          </button>
        </div>
      )}

      {formOpen && (
        <section className="sheet mb-8 p-5 sm:p-8" aria-labelledby="voice-form-heading">
          <h2 id="voice-form-heading" className="text-section-title mb-6">
            {editingProfile ? `Edit ${editingProfile.name}` : 'New voice'}
          </h2>
          <BrandProfileForm
            key={editingProfile?.id ?? 'new-profile'}
            profile={editingProfile}
            onSubmit={editingProfile ? handleUpdateProfile : handleCreateProfile}
            onCancel={closeForm}
            isLoading={saving}
          />
        </section>
      )}

      {loading ? (
        <div role="status" className="space-y-5">
          <span className="sr-only">Loading your brand voices</span>
          {[1, 2].map((slot) => (
            <div key={slot} className="sheet h-56 animate-pulse" />
          ))}
        </div>
      ) : loadFailed ? (
        <EmptyState
          title="Your brand voices didn’t load"
          action={
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="cta-primary h-11 rounded-xs px-6"
            >
              Try again
            </button>
          }
        >
          {PROFILES_UNAVAILABLE.split('. ')[1]}
        </EmptyState>
      ) : profiles.length === 0 ? (
        !formOpen && (
          <EmptyState
            title="No brand voices yet"
            action={
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="cta-primary h-12 rounded-xs px-7 text-base"
              >
                Create your first voice
              </button>
            }
          >
            Pick a few words for how you sound, list the ones you’d never use, and paste a paragraph
            you’re proud of.
          </EmptyState>
        )
      ) : (
        <div className="space-y-5">
          {profiles.map((profile) => (
            <BrandProfileCard
              key={profile.id}
              profile={profile}
              onEdit={(p) => {
                setShowForm(false)
                setEditingProfile(p)
                window.scrollTo({ top: 0 })
              }}
              onDelete={handleDeleteProfile}
              onSetDefault={handleSetDefault}
            />
          ))}
        </div>
      )}
    </AppShell>
  )
}

export default function BrandPageClient() {
  return useBrandPageView()
}
