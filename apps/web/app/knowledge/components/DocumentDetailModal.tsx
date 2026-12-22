'use client'

import { Fragment, useCallback, useEffect, useState } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import {
  TrashIcon,
  XMarkIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from '@heroicons/react/24/outline'
import { apiFetch, API_ENDPOINTS } from '../../../lib/api'
import type { KBDocument, KBChunk, KBChunksResponse } from '../../../types/knowledge'
import { FILE_TYPE_CONFIG, formatBytes } from '../../../types/knowledge'
import { formatDisplayDate, formatNumber } from '@/lib/format'

interface DocumentDetailModalProps {
  document: KBDocument | null
  isOpen: boolean
  onClose: () => void
  onDelete: (docId: string, filename: string) => void
  matchedChunkIds?: Set<string>
  chunkScores?: Map<string, number>
}

export default function DocumentDetailModal({
  document,
  isOpen,
  onClose,
  onDelete,
  matchedChunkIds,
  chunkScores,
}: DocumentDetailModalProps) {
  const [chunks, setChunks] = useState<KBChunk[]>([])
  const [totalChunks, setTotalChunks] = useState(0)
  const [loadingChunks, setLoadingChunks] = useState(false)
  const [expandedChunks, setExpandedChunks] = useState<Set<number>>(new Set())
  const [offset, setOffset] = useState(0)
  const limit = 20

  const fetchChunks = useCallback(
    async (newOffset: number) => {
      if (!document) return
      setLoadingChunks(true)
      try {
        const data = await apiFetch<KBChunksResponse>(
          `${API_ENDPOINTS.knowledge.chunks(document.id)}?limit=${limit}&offset=${newOffset}`
        )
        if (newOffset === 0) {
          setChunks(data.chunks)
        } else {
          setChunks((prev) => [...prev, ...data.chunks])
        }
        setTotalChunks(data.total)
      } catch {
        // If chunks endpoint fails, show empty
        setChunks([])
        setTotalChunks(0)
      } finally {
        setLoadingChunks(false)
      }
    },
    [document]
  )

  useEffect(() => {
    if (isOpen && document) {
      setChunks([])
      setOffset(0)
      setExpandedChunks(new Set())
      fetchChunks(0)
    }
  }, [isOpen, document, fetchChunks])

  const loadMore = () => {
    const newOffset = offset + limit
    setOffset(newOffset)
    fetchChunks(newOffset)
  }

  const toggleExpand = (chunkIndex: number) => {
    setExpandedChunks((prev) => {
      const next = new Set(prev)
      if (next.has(chunkIndex)) next.delete(chunkIndex)
      else next.add(chunkIndex)
      return next
    })
  }

  if (!document) return null

  const ext = document.file_type.toLowerCase()
  const typeConfig = FILE_TYPE_CONFIG[ext]
  const hasMore = chunks.length < totalChunks

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 overlay-scrim" aria-hidden="true" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto overscroll-contain">
          <div className="flex min-h-full items-center justify-center p-4">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-3xl transform overflow-hidden rounded-xs bg-card text-left align-middle transition">
                {/* Header */}
                <div className="px-6 py-4 border-b border-border">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="min-w-0">
                        <Dialog.Title className="text-lg font-semibold text-foreground truncate">
                          {document.title || document.filename}
                        </Dialog.Title>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <span className="text-sm">
                            {typeConfig?.label || ext.toUpperCase()}
                          </span>
                          <span
                            className={`text-sm font-semibold ${
                              document.status === 'ready'
                                ? 'text-success'
                                : document.status === 'processing'
                                  ? 'text-foreground'
                                  : 'text-destructive'
                            }`}
                          >
                            {document.status}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {formatBytes(document.file_size_bytes)}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {document.chunk_count} chunks
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {formatDisplayDate(document.created_at)}
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      aria-label="Close"
                      type="button"
                      onClick={onClose}
                      className="text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <XMarkIcon aria-hidden="true" className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                {/* Chunks list */}
                <div className="px-6 py-4 max-h-[60vh] overflow-y-auto">
                  <h3 className="text-sm font-medium text-foreground mb-3">
                    Chunks ({totalChunks})
                  </h3>
                  {loadingChunks && chunks.length === 0 ? (
                    <div className="py-8 text-center text-sm text-muted-foreground">
                      Loading chunks…
                    </div>
                  ) : chunks.length === 0 ? (
                    <div className="py-8 text-center text-sm text-muted-foreground">
                      No chunks available.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {chunks.map((chunk) => {
                        const isMatched = matchedChunkIds?.has(chunk.id)
                        const score = chunkScores?.get(chunk.id)
                        const isExpanded = expandedChunks.has(chunk.chunk_index)
                        const preview =
                          chunk.content.length > 300 && !isExpanded
                            ? chunk.content.slice(0, 300) + '...'
                            : chunk.content

                        return (
                          <div
                            key={chunk.id}
                            className={`rounded-xs border p-3 ${
                              isMatched
                                ? 'border-primary bg-accent'
                                : 'border-border'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <div className="flex items-center gap-2">
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-xs bg-muted text-sm font-medium text-muted-foreground">
                                  #{chunk.chunk_index + 1}
                                </span>
                                {chunk.page_number != null && (
                                  <span className="text-sm text-muted-foreground">
                                    p.{chunk.page_number}
                                  </span>
                                )}
                                {chunk.section_title && (
                                  <span className="text-sm text-muted-foreground truncate max-w-[200px]">
                                    {chunk.section_title}
                                  </span>
                                )}
                                <span className="text-sm text-muted-foreground">
                                  {chunk.token_count} tokens
                                </span>
                              </div>
                              {isMatched && score != null && (
                                <span className="text-sm font-medium text-foreground">
                                  Score: {formatNumber(score, 2)}
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-foreground whitespace-pre-wrap wrap-break-word">
                              {preview}
                            </p>
                            {chunk.content.length > 300 && (
                              <button
                                type="button"
                                onClick={() => toggleExpand(chunk.chunk_index)}
                                className="mt-1 text-sm text-foreground hover:text-foreground flex items-center gap-0.5"
                              >
                                {isExpanded ? (
                                  <>
                                    Show less <ChevronUpIcon aria-hidden="true" className="h-3 w-3" />
                                  </>
                                ) : (
                                  <>
                                    Show more <ChevronDownIcon aria-hidden="true" className="h-3 w-3" />
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        )
                      })}

                      {hasMore && (
                        <button
                          type="button"
                          onClick={loadMore}
                          disabled={loadingChunks}
                          className="w-full py-2 text-sm text-foreground hover:text-foreground font-medium disabled:opacity-50"
                        >
                          {loadingChunks ? 'Loading…' : `Load more (${chunks.length}/${totalChunks})`}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="px-6 py-4 border-t border-border flex justify-between">
                  <button
                    type="button"
                    onClick={() => onDelete(document.id, document.filename)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-destructive hover:text-destructive hover:bg-destructive-muted rounded-xs transition-colors"
                  >
                    <TrashIcon aria-hidden="true" className="h-4 w-4" />
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="cta-secondary px-4 py-2 text-sm rounded-xs"
                  >
                    Close
                  </button>
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}
