'use client'

import type { ScheduledPost } from '../../../types/social'
import { PLATFORM_CONFIG } from '../../../types/social'
import { formatDisplayDateTime } from '@/lib/format'

interface ScheduledPostCardProps {
  post: ScheduledPost
  onCancel: (id: string) => void
}

export default function ScheduledPostCard({ post, onCancel }: ScheduledPostCardProps) {
  const canCancel = post.status === 'scheduled' || post.status === 'draft'

  return (
    <li className="px-5 py-4 sm:px-6">
      <p className="line-clamp-2">{post.content.text}</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-6 text-sm">
        <p className="text-muted-foreground">
          {PLATFORM_CONFIG[post.platform].name}, {formatDisplayDateTime(post.scheduled_at)}
          {post.recurrence !== 'none' && `, repeats ${post.recurrence}`}.{' '}
          <span
            className={`font-semibold capitalize ${
              post.status === 'failed'
                ? 'text-destructive'
                : post.status === 'published'
                  ? 'text-success'
                  : 'text-foreground'
            }`}
          >
            {post.status}
          </span>
        </p>
        {canCancel && (
          <button
            type="button"
            onClick={() => onCancel(post.id)}
            className="label-link text-destructive"
          >
            Cancel post
          </button>
        )}
      </div>
      {post.error_message && <p className="mt-1 text-sm text-destructive">{post.error_message}</p>}
    </li>
  )
}
