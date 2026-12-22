'use client'

import { useCallback, useEffect, useState } from 'react'
import { Tab } from '@headlessui/react'
import { API_ENDPOINTS, apiFetch } from '../../lib/api'
import { useToast } from '../../hooks/useToast'
import { useConfirmModal } from '../../hooks/useConfirmModal'
import { useLlmConfig } from '../../hooks/useLlmConfig'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import FeatureUnavailable from '../../components/FeatureUnavailable'
import type { KBDocument, KBStatsWithLimits } from '../../types/knowledge'
import DocumentsTab from './components/DocumentsTab'
import SearchTab from './components/SearchTab'
import UsageTab from './components/UsageTab'

export default function KnowledgePage() {
  const [documents, setDocuments] = useState<KBDocument[]>([])
  const [stats, setStats] = useState<KBStatsWithLimits | null>(null)
  const [loading, setLoading] = useState(true)
  const [backendError, setBackendError] = useState<string | null>(null)

  const { showToast, ToastComponent } = useToast()
  const { confirm, ConfirmModalComponent } = useConfirmModal()
  const { features } = useLlmConfig()
  const kbOff = features?.knowledge_base === false

  const fetchDocuments = useCallback(async () => {
    try {
      const data = await apiFetch<{ documents: KBDocument[] }>(
        API_ENDPOINTS.knowledge.documents
      )
      setDocuments(data.documents || [])
    } catch {
      setDocuments([])
      setBackendError('Your documents didn’t load. Drafts are written without them until this is fixed.')
    }
  }, [])

  const fetchStats = useCallback(async () => {
    try {
      const data = await apiFetch<KBStatsWithLimits>(API_ENDPOINTS.knowledge.stats)
      setStats(data)
    } catch {
      setStats(null)
      setBackendError('Your documents didn’t load. Drafts are written without them until this is fixed.')
    }
  }, [])

  const refresh = useCallback(async () => {
    await Promise.all([fetchDocuments(), fetchStats()])
  }, [fetchDocuments, fetchStats])

  useEffect(() => {
    if (kbOff) return
    refresh().finally(() => setLoading(false))
  }, [refresh, kbOff])

  const handleDelete = useCallback(
    async (docId: string, filename: string) => {
      const confirmed = await confirm({
        title: `Delete "${filename}"?`,
        message: 'This will permanently remove the document and all its chunks. This action cannot be undone.',
        variant: 'danger',
        confirmLabel: 'Delete',
      })
      if (!confirmed) return

      try {
        await apiFetch(API_ENDPOINTS.knowledge.document(docId), {
          method: 'DELETE',
        })
        showToast({ message: `Deleted "${filename}"`, variant: 'success' })
        await refresh()
      } catch (err) {
        showToast({
          message: err instanceof Error ? err.message : 'Delete failed',
          variant: 'error',
        })
      }
    },
    [confirm, showToast, refresh]
  )

  const tabNames = ['Documents', 'Search', 'Usage']

  if (kbOff) {
    return (
      <FeatureUnavailable
        title="Knowledge Base"
        message="The knowledge base is turned off for now. It needs a document-embeddings service that isn’t set up yet, so drafts are written without it."
      />
    )
  }

  return (
    <Tab.Group>
      <AppShell
        board
        top={
          <PageTop
            plain
            title="Knowledge base"
            lead="Upload style guides, product specs or research, and Blog AI can refer to them while it writes."
          >
            <Tab.List className="mt-6 flex flex-wrap gap-1">
              {tabNames.map((tab) => (
                <Tab
                  key={tab}
                  className="min-h-11 rounded-xs px-3 text-[0.9375rem] font-semibold hover:bg-accent data-[selected]:hover:bg-primary data-[selected]:bg-primary data-[selected]:text-primary-foreground md:min-h-9"
                >
                  {tab}
                </Tab>
              ))}
            </Tab.List>
          </PageTop>
        }
      >
        {backendError && (
          <p className="notice mb-6 text-destructive" role="alert">
            {backendError}
          </p>
        )}

        <Tab.Panels>
          <Tab.Panel>
            <DocumentsTab
              documents={documents}
              loading={loading}
              tierLimits={stats?.tier_limits}
              onRefresh={refresh}
              showToast={showToast}
              confirmDelete={handleDelete}
            />
          </Tab.Panel>
          <Tab.Panel>
            <SearchTab documents={documents} />
          </Tab.Panel>
          <Tab.Panel>
            <UsageTab stats={stats} />
          </Tab.Panel>
        </Tab.Panels>

        <ToastComponent />
        <ConfirmModalComponent />
      </AppShell>
    </Tab.Group>
  )
}
