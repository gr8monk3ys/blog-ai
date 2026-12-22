'use client'

import { useState } from 'react'
import { TrashIcon } from '@heroicons/react/24/outline'
import type { KBDocument, KBTierLimits } from '../../../types/knowledge'
import { FILE_TYPE_CONFIG, formatBytes } from '../../../types/knowledge'
import UploadDropZone from './UploadDropZone'
import DocumentDetailModal from './DocumentDetailModal'

interface DocumentsTabProps {
  documents: KBDocument[]
  loading: boolean
  tierLimits?: KBTierLimits | null
  onRefresh: () => void
  showToast: (opts: { message: string; variant: 'success' | 'error' | 'warning' }) => void
  confirmDelete: (docId: string, filename: string) => void
}

export default function DocumentsTab({
  documents,
  loading,
  tierLimits,
  onRefresh,
  showToast,
  confirmDelete,
}: DocumentsTabProps) {
  const [selectedDoc, setSelectedDoc] = useState<KBDocument | null>(null)

  return (
    <div className="space-y-6">
      <UploadDropZone
        onUploadComplete={onRefresh}
        tierLimits={tierLimits}
        showToast={showToast}
      />

      {/* Document list */}
      {loading ? (
        <div className="animate-pulse space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 bg-border rounded-xs" />
          ))}
        </div>
      ) : documents.length === 0 ? (
        <div className="text-lg">
          <p>No documents yet. The first one you upload shows up here.</p>
        </div>
      ) : (
        <div className="sheet overflow-x-auto">
          <table className="min-w-full divide-y divide-border">
            <thead>
              <tr>
                <th className="px-4 py-3 text-left text-sm font-semibold">
                  Document
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold">
                  Type
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold">
                  Chunks
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold">
                  Size
                </th>
                <th className="px-4 py-3 text-left text-sm font-semibold">
                  Status
                </th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="bg-card divide-y divide-border">
              {documents.map((doc) => {
                const ext = doc.file_type.toLowerCase()
                const typeConfig = FILE_TYPE_CONFIG[ext]
                return (
                  <tr
                    key={doc.id}
                    onClick={() => setSelectedDoc(doc)}
                    className="cursor-pointer hover:bg-muted transition-colors"
                  >
                    <td className="px-4 py-3 text-sm text-foreground">
                      {doc.title || doc.filename}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="text-sm"
                      >
                        {typeConfig?.label || ext}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {doc.chunk_count}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {formatBytes(doc.file_size_bytes)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-sm font-semibold ${
                          doc.status === 'ready'
                            ? 'text-success'
                            : doc.status === 'processing'
                              ? 'text-foreground'
                              : 'text-destructive'
                        }`}
                      >
                        {doc.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          confirmDelete(doc.id, doc.filename)
                        }}
                        className="text-muted-foreground hover:text-destructive transition-colors"
                        aria-label={`Delete ${doc.filename}`}
                      >
                        <TrashIcon aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <DocumentDetailModal
        document={selectedDoc}
        isOpen={selectedDoc !== null}
        onClose={() => setSelectedDoc(null)}
        onDelete={(docId, filename) => {
          setSelectedDoc(null)
          confirmDelete(docId, filename)
        }}
      />
    </div>
  )
}
