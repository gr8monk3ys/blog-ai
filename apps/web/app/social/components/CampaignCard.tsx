'use client'

import type { Campaign } from '../../../types/social'
import { PLATFORM_CONFIG } from '../../../types/social'
import { formatDisplayDate } from '@/lib/format'

interface CampaignCardProps {
  campaign: Campaign
  onPause: (id: string) => void
  onResume: (id: string) => void
  onCancel: (id: string) => void
}

export default function CampaignCard({ campaign, onPause, onResume, onCancel }: CampaignCardProps) {
  const canPause = campaign.status === 'active'
  const canResume = campaign.status === 'paused'
  const canCancel = campaign.status === 'active' || campaign.status === 'paused' || campaign.status === 'draft'

  const platforms = campaign.platforms.map((pc) => PLATFORM_CONFIG[pc.platform].name).join(', ')

  return (
    <li className="px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h3 className="text-card-title">{campaign.name}</h3>
        <span
          className={`font-semibold capitalize ${campaign.status === 'active' ? 'text-success' : 'text-muted-foreground'}`}
        >
          {campaign.status}
        </span>
      </div>
      {campaign.description && <p className="mt-1 line-clamp-2">{campaign.description}</p>}
      <p className="mt-1 text-sm text-muted-foreground">
        {campaign.post_count} post{campaign.post_count !== 1 ? 's' : ''}
        {platforms && ` on ${platforms}`}
        {campaign.scheduled_at && `, starts ${formatDisplayDate(campaign.scheduled_at)}`}
        {campaign.tags && campaign.tags.length > 0 && `. Tagged ${campaign.tags.join(', ')}`}
      </p>
      <div className="mt-2 flex flex-wrap gap-x-6 text-sm">
        {canPause && (
          <button type="button" onClick={() => onPause(campaign.id)} className="label-link">
            Pause
          </button>
        )}
        {canResume && (
          <button type="button" onClick={() => onResume(campaign.id)} className="label-link">
            Resume
          </button>
        )}
        {canCancel && (
          <button
            type="button"
            onClick={() => onCancel(campaign.id)}
            className="label-link text-destructive"
          >
            Cancel campaign
          </button>
        )}
      </div>
    </li>
  )
}
