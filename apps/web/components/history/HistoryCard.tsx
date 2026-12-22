'use client'

import { useState } from 'react'
import Link from 'next/link'
import FavoriteButton from './FavoriteButton'
import { useConfirmModal } from '../../hooks/useConfirmModal'
import type { GeneratedContentItem } from '../../types/history'

interface HistoryCardProps {
  item: GeneratedContentItem
  onDelete?: (id: string) => void
  onFavoriteToggle?: (id: string, newStatus: boolean) => void
}

/**
 * Format date to relative time
 */
function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / (1000 * 60))
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

  if (diffMins < 1) return 'Just now'
  if (diffMins < 60) return `${diffMins}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  })
}

/**
 * Truncate text to a maximum length
 */
function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  return text.slice(0, maxLength).trim() + '...'
}

/**
 * Get a preview title from the content
 */
function getPreviewTitle(item: GeneratedContentItem): string {
  // Use explicit title if available
  if (item.title) return item.title

  // Try to extract from inputs
  const inputs = item.inputs as Record<string, unknown>
  if (inputs.topic) return String(inputs.topic)
  if (inputs.title) return String(inputs.title)
  if (inputs.subject) return String(inputs.subject)

  // Extract first line of output
  const lines = item.output.split('\n')
  const firstLine = (lines[0] || '').replace(/^#+\s*/, '')
  return truncateText(firstLine || 'Untitled', 60)
}

export default function HistoryCard({
  item,
  onDelete,
  onFavoriteToggle,
}: HistoryCardProps) {
  const { confirm, ConfirmModalComponent } = useConfirmModal()
  const [copied, setCopied] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(item.output)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  const handleDelete = async () => {
    if (!onDelete || isDeleting) return

    const confirmed = await confirm({
      title: 'Delete this draft?',
      message: 'It goes for good. There is no undo.',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      variant: 'danger',
    })

    if (!confirmed) return

    setIsDeleting(true)
    try {
      await onDelete(item.id)
    } catch (err) {
      console.error('Failed to delete:', err)
      setIsDeleting(false)
    }
  }

  const previewTitle = getPreviewTitle(item)
  const previewOutput = truncateText(
    item.output.replace(/^#+\s*[^\n]+\n*/, '').replace(/\n/g, ' '),
    150
  )

  return (
    <li
      className={`grid gap-x-8 gap-y-3 border-b border-border py-5 md:grid-cols-[1fr_auto] ${
        isDeleting ? 'pointer-events-none opacity-50' : ''
      }`}
    >
      <ConfirmModalComponent />
      <div className="min-w-0">
        <h2 className="text-card-title flex items-start gap-2">
          <span className="min-w-0 break-words">{previewTitle}</span>
          <FavoriteButton
            contentId={item.id}
            isFavorite={item.is_favorite}
            onToggle={(newStatus) => onFavoriteToggle?.(item.id, newStatus)}
            size="md"
            className="-mt-1.5"
          />
        </h2>
        <p className="mt-1.5 line-clamp-2 max-w-[70ch] text-muted-foreground">{previewOutput}</p>
        <p className="mt-2 text-sm">
          {item.tool_name || item.tool_id}, <time dateTime={item.created_at}>{formatRelativeTime(item.created_at)}</time>
        </p>
      </div>

      <div className="flex items-center gap-x-5">
        <Link href={`/tools/${item.tool_id}?from=${item.id}`} className="cta-secondary h-10 rounded-xs px-4">
          Open
        </Link>
        <button type="button" onClick={handleCopy} className="label-link">
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={isDeleting}
          className="label-link text-muted-foreground hover:text-destructive"
        >
          Delete
        </button>
      </div>
    </li>
  )
}
