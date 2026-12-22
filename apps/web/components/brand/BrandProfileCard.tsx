'use client'

import { BrandProfile, INDUSTRIES } from '../../types/brand'

interface BrandProfileCardProps {
  profile: BrandProfile
  onEdit?: (profile: BrandProfile) => void
  onDelete?: (profile: BrandProfile) => void
  onSetDefault?: (profile: BrandProfile) => void
}

/** A voice shown in its own words: the sample is the largest thing on the sheet. */
export default function BrandProfileCard({
  profile,
  onEdit,
  onDelete,
  onSetDefault,
}: BrandProfileCardProps): React.ReactElement {
  const industryLabel = profile.industry
    ? INDUSTRIES.find((i) => i.value === profile.industry)?.label || profile.industry
    : null

  return (
    <article className="sheet grid gap-x-10 gap-y-6 p-5 sm:p-6 lg:grid-cols-[15rem_minmax(0,1fr)_17rem]">
      <div>
        <h2 className="text-card-title break-words">{profile.name}</h2>
        {profile.isDefault && <p className="mt-1 font-semibold text-mark">Used by default</p>}
        <p className="mt-1 text-sm text-muted-foreground">
          {industryLabel ? `${industryLabel}, ` : ''}
          {profile.writingStyle} style
        </p>
      </div>

      <div className="min-w-0">
        {profile.exampleContent ? (
          <blockquote className="line-clamp-5 text-xl leading-snug font-medium text-pretty">
            {profile.exampleContent}
          </blockquote>
        ) : (
          <p className="text-muted-foreground">
            No writing sample yet. Add a paragraph you like and drafts will sound closer to you.
          </p>
        )}
        {profile.targetAudience && (
          <p className="mt-4 line-clamp-2 text-sm text-muted-foreground">
            For {profile.targetAudience}
          </p>
        )}
      </div>

      <dl className="space-y-3 text-sm">
        {profile.toneKeywords.length > 0 && (
          <div>
            <dt className="font-semibold">Sounds</dt>
            <dd>{profile.toneKeywords.join(', ')}</dd>
          </div>
        )}
        {profile.preferredWords.length > 0 && (
          <div>
            <dt className="font-semibold">Says</dt>
            <dd>{profile.preferredWords.slice(0, 6).join(', ')}</dd>
          </div>
        )}
        {profile.avoidWords.length > 0 && (
          <div>
            <dt className="font-semibold">Never says</dt>
            <dd className="flex flex-wrap gap-x-2.5">
              {profile.avoidWords.slice(0, 6).map((word) => (
                <del key={word} className="proof-del">
                  {word}
                </del>
              ))}
            </dd>
          </div>
        )}
      </dl>

      <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border pt-4 text-sm lg:col-span-3">
        {onEdit && (
          <button
            type="button"
            onClick={() => onEdit(profile)}
            className="label-link"
            aria-label={`Edit ${profile.name}`}
          >
            Edit
          </button>
        )}
        {!profile.isDefault && onSetDefault && (
          <button
            type="button"
            onClick={() => onSetDefault(profile)}
            className="label-link"
            aria-label={`Use ${profile.name} by default`}
          >
            Use by default
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={() => onDelete(profile)}
            className="label-link text-destructive"
            aria-label={`Delete ${profile.name}`}
          >
            Delete
          </button>
        )}
      </div>
    </article>
  )
}
