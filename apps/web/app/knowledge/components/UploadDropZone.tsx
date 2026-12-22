'use client'

import { useCallback, useRef, useState } from 'react'
import {
  ArrowUpTrayIcon,
  DocumentTextIcon,
  XMarkIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
} from '@heroicons/react/24/outline'
import { API_ENDPOINTS, getDefaultHeaders } from '../../../lib/api'
import type { KBTierLimits } from '../../../types/knowledge'
import { formatBytes } from '../../../types/knowledge'
import { Meter } from '../../../components/ui/Meter'

type FileStatus = 'queued' | 'uploading' | 'done' | 'error'

interface QueuedFile {
  file: File
  status: FileStatus
  progress: number
  error?: string
  xhr?: XMLHttpRequest
}

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.doc', '.txt', '.md', '.markdown'])
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf('.')
  return dot >= 0 ? filename.slice(dot).toLowerCase() : ''
}

function validateFile(file: File): string | null {
  const ext = getExtension(file.name)
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return `Unsupported file type: ${ext}`
  }
  if (file.size > MAX_FILE_SIZE) {
    return `File too large (${formatBytes(file.size)}). Max 10MB.`
  }
  return null
}

interface UploadDropZoneProps {
  onUploadComplete: () => void
  tierLimits?: KBTierLimits | null
  showToast: (opts: { message: string; variant: 'success' | 'error' | 'warning' }) => void
}

export default function UploadDropZone({
  onUploadComplete,
  tierLimits,
  showToast,
}: UploadDropZoneProps) {
  const [isDragOver, setIsDragOver] = useState(false)
  const [queue, setQueue] = useState<QueuedFile[]>([])
  const [isUploading, setIsUploading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const atDocLimit =
    tierLimits != null &&
    tierLimits.max_documents != null &&
    tierLimits.current_documents >= tierLimits.max_documents

  const nearDocLimit =
    tierLimits != null &&
    tierLimits.max_documents != null &&
    !atDocLimit &&
    tierLimits.current_documents / tierLimits.max_documents > 0.8

  const addFiles = useCallback(
    (files: FileList | File[]) => {
      if (atDocLimit) {
        showToast({
          message: 'Document limit reached. Upgrade your plan to upload more.',
          variant: 'error',
        })
        return
      }

      const newQueued: QueuedFile[] = []
      for (const file of Array.from(files)) {
        const err = validateFile(file)
        if (err) {
          newQueued.push({ file, status: 'error', progress: 0, error: err })
        } else {
          newQueued.push({ file, status: 'queued', progress: 0 })
        }
      }
      setQueue((prev) => [...prev, ...newQueued])
    },
    [atDocLimit, showToast]
  )

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setIsDragOver(false)
      if (e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files)
      }
    },
    [addFiles]
  )

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        addFiles(e.target.files)
      }
      e.target.value = ''
    },
    [addFiles]
  )

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => {
      const item = prev[index]
      if (item?.xhr && item.status === 'uploading') {
        item.xhr.abort()
      }
      return prev.filter((_, i) => i !== index)
    })
  }, [])

  const uploadFile = useCallback(
    (queuedFile: QueuedFile, index: number): Promise<void> => {
      return new Promise((resolve) => {
        const xhr = new XMLHttpRequest()
        queuedFile.xhr = xhr

        setQueue((prev) =>
          prev.map((item, i) =>
            i === index ? { ...item, status: 'uploading' as const, progress: 0, xhr } : item
          )
        )

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const pct = Math.round((e.loaded / e.total) * 100)
            setQueue((prev) =>
              prev.map((item, i) => (i === index ? { ...item, progress: pct } : item))
            )
          }
        }

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            setQueue((prev) =>
              prev.map((item, i) =>
                i === index ? { ...item, status: 'done' as const, progress: 100 } : item
              )
            )
          } else {
            let errMsg = 'Upload failed'
            try {
              const body = JSON.parse(xhr.responseText) as { detail?: string | { error?: string } } | null
              const detail = body?.detail
              if (typeof detail === 'string') errMsg = detail
              else if (detail?.error) errMsg = detail.error
            } catch {
              // ignore parse error
            }
            setQueue((prev) =>
              prev.map((item, i) =>
                i === index ? { ...item, status: 'error' as const, error: errMsg } : item
              )
            )
          }
          resolve()
        }

        xhr.onerror = () => {
          setQueue((prev) =>
            prev.map((item, i) =>
              i === index
                ? { ...item, status: 'error' as const, error: 'Network error' }
                : item
            )
          )
          resolve()
        }

        xhr.onabort = () => {
          setQueue((prev) =>
            prev.map((item, i) =>
              i === index
                ? { ...item, status: 'error' as const, error: 'Cancelled' }
                : item
            )
          )
          resolve()
        }

        const formData = new FormData()
        formData.append('file', queuedFile.file)

        // We need to get auth headers, but XHR doesn't support async open
        // So we get headers first, then send
        getDefaultHeaders().then((headers) => {
          xhr.open('POST', API_ENDPOINTS.knowledge.upload)
          // Set auth headers (skip Content-Type — browser sets multipart boundary)
          for (const [key, value] of Object.entries(headers)) {
            if (key !== 'Content-Type') {
              xhr.setRequestHeader(key, value as string)
            }
          }
          xhr.send(formData)
        })
      })
    },
    []
  )

  const startUpload = useCallback(async () => {
    setIsUploading(true)
    const pendingIndices = queue
      .map((item, i) => (item.status === 'queued' ? i : -1))
      .filter((i) => i >= 0)

    let successCount = 0
    for (const idx of pendingIndices) {
      // Re-read queue to get current item (may have been cancelled)
      const current = queue[idx]
      if (!current || current.status !== 'queued') continue
      await uploadFile(current, idx)
      // Check if it succeeded
      setQueue((prev) => {
        if (prev[idx]?.status === 'done') successCount++
        return prev
      })
    }

    setIsUploading(false)
    if (successCount > 0) {
      onUploadComplete()
      showToast({
        message: `${successCount} file${successCount > 1 ? 's' : ''} uploaded successfully`,
        variant: 'success',
      })
    }
  }, [queue, uploadFile, onUploadComplete, showToast])

  const hasPending = queue.some((f) => f.status === 'queued')

  const statusIcon = (status: FileStatus) => {
    switch (status) {
      case 'done':
        return <CheckCircleIcon aria-hidden="true" className="h-5 w-5 text-success" />
      case 'error':
        return <ExclamationCircleIcon aria-hidden="true" className="h-5 w-5 text-destructive" />
      default:
        return null
    }
  }

  return (
    <div className="space-y-3">
      {/* Quota warnings */}
      {atDocLimit && (
        <div className="px-4 py-3 rounded-xs border-l-4 border-destructive bg-destructive-muted text-sm text-destructive">
          Document limit reached. <a href="/pricing" className="underline font-medium">Upgrade Your Plan</a> to upload more.
        </div>
      )}
      {nearDocLimit && (
        <div className="px-4 py-3 rounded-xs bg-accent border border-border text-sm text-foreground">
          Approaching document limit ({tierLimits!.current_documents}/{tierLimits!.max_documents}).
        </div>
      )}

      {/* Drop zone */}
      <div
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !atDocLimit && inputRef.current?.click()}
        className={`flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-xs transition-colors ${
          atDocLimit
            ? 'border-border bg-muted cursor-not-allowed opacity-60'
            : isDragOver
              ? 'border-primary bg-accent cursor-copy'
              : 'border-border bg-muted hover:bg-muted cursor-pointer'
        }`}
      >
        <ArrowUpTrayIcon aria-hidden="true" className={`h-8 w-8 mb-2 ${isDragOver ? 'text-primary' : 'text-muted-foreground'}`} />
        <p className="text-sm text-muted-foreground">
          {atDocLimit ? (
            'Upload disabled — document limit reached'
          ) : isDragOver ? (
            <span className="text-foreground font-semibold">Drop files here</span>
          ) : (
            <>
              <span className="font-semibold">Click to upload</span> or drag and drop
            </>
          )}
        </p>
        <p className="text-sm text-muted-foreground mt-1">
          PDF, DOCX, TXT, or MD (max 10MB)
        </p>
        <input
          name="files"
          autoComplete="off"
          ref={inputRef}
          type="file"
          className="hidden"
          accept=".pdf,.docx,.doc,.txt,.md,.markdown"
          multiple
          onChange={handleFileInput}
          disabled={atDocLimit}
        />
      </div>

      {/* File queue */}
      <>
        {queue.length > 0 && (
          <div className="space-y-2">
            {queue.map((item, idx) => {
              return (
                <div
                  key={`${item.file.name}-${idx}`}
                  className="flex items-center gap-3 px-3 py-2 rounded-xs bg-card border border-border"
                >
                  <DocumentTextIcon aria-hidden="true"
                    className="h-5 w-5 shrink-0 text-muted-foreground"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-foreground truncate">
                        {item.file.name}
                      </p>
                      <span className="text-sm text-muted-foreground ml-2 shrink-0">
                        {formatBytes(item.file.size)}
                      </span>
                    </div>
                    {/* Progress bar */}
                    {item.status === 'uploading' && (
                      <Meter value={item.progress} className="mt-1 h-1.5" />
                    )}
                    {item.status === 'error' && item.error && (
                      <p className="text-sm text-destructive mt-0.5">{item.error}</p>
                    )}
                  </div>
                  {/* Status / remove */}
                  <div className="shrink-0 flex items-center gap-1">
                    {statusIcon(item.status)}
                    {item.status === 'uploading' && (
                      <span className="text-sm text-foreground font-medium">{item.progress}%</span>
                    )}
                    {item.status === 'queued' && (
                      <span className="text-sm text-muted-foreground">Queued</span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        removeFromQueue(idx)
                      }}
                      className="text-muted-foreground hover:text-destructive transition-colors p-0.5"
                      aria-label={`Remove ${item.file.name}`}
                    >
                      <XMarkIcon aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )
            })}

            {/* Upload button */}
            {hasPending && (
              <button
                type="button"
                onClick={startUpload}
                disabled={isUploading}
                className="cta-primary w-full px-4 py-2 text-sm rounded-xs"
              >
                {isUploading ? 'Uploading…' : `Upload ${queue.filter((f) => f.status === 'queued').length} file(s)`}
              </button>
            )}
          </div>
        )}
      </>
    </div>
  )
}
