'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { API_ENDPOINTS, getDefaultHeaders } from '../../lib/api'
import { useToast } from '../../hooks/useToast'
import SingleImageTab from './components/SingleImageTab'
import BlogImagesTab from './components/BlogImagesTab'
import type { ImageStylesResponse } from '../../types/images'
import { useUrlSearchParam } from '../../hooks/useUrlSearchParam'
import { useLlmConfig } from '../../hooks/useLlmConfig'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { FilterBar } from '../../components/ui/FilterBar'
import FeatureUnavailable from '../../components/FeatureUnavailable'

const TABS = [
  { id: 'single', label: 'One image' },
  { id: 'blog', label: 'A set for a post' },
] as const

type TabId = (typeof TABS)[number]['id']

const isTabId = (value: string): value is TabId => TABS.some((tab) => tab.id === value)

export default function ImageGenerationPage() {
  // ?tab= deep-links the active tab.
  const [activeTab, setActiveTab] = useUrlSearchParam<TabId>('tab', 'single', isTabId)
  const [styles, setStyles] = useState<ImageStylesResponse | null>(null)
  const [proAccess, setProAccess] = useState<boolean | null>(null)
  const { showToast, ToastComponent } = useToast()
  const { features } = useLlmConfig()

  useEffect(() => {
    async function checkAccess() {
      try {
        const headers = await getDefaultHeaders()
        const res = await fetch(API_ENDPOINTS.images.health, { headers })
        if (res.status === 402 || res.status === 403) {
          setProAccess(false)
        } else {
          setProAccess(true)
        }
      } catch {
        setProAccess(true)
      }
    }

    async function fetchStyles() {
      try {
        const headers = await getDefaultHeaders()
        const res = await fetch(API_ENDPOINTS.images.styles, { headers })
        if (res.ok) {
          const data = (await res.json()) as ImageStylesResponse
          setStyles(data)
        }
      } catch {
        // Non-critical
      }
    }

    checkAccess()
    fetchStyles()
  }, [])

  if (features?.image_generation === false) {
    return (
      <FeatureUnavailable
        title="Images"
        message="Image generation is turned off for now. Drafts are written by Claude, and pictures need an image model that isn’t set up yet."
      />
    )
  }

  if (proAccess === false) {
    return (
      <AppShell
        board
        top={
          <PageTop
            plain
            title="Images"
            lead="Making images for your posts and social channels comes with the Pro plan."
          />
        }
      >
        <Link href="/pricing" className="cta-primary h-12 rounded-xs px-7 text-base">
          See Pro
        </Link>
      </AppShell>
    )
  }

  return (
    <AppShell
      board
      top={
        <PageTop plain title="Images" lead="Describe a picture, or paste a post and get a set that fits it.">
          <FilterBar
            label="What to make"
            className="mt-6"
            options={[...TABS]}
            value={activeTab}
            onChange={setActiveTab}
          />
        </PageTop>
      }
    >
      {activeTab === 'single' && <SingleImageTab styles={styles} showToast={showToast} />}
      {activeTab === 'blog' && <BlogImagesTab styles={styles} showToast={showToast} />}

      <ToastComponent />
    </AppShell>
  )
}
