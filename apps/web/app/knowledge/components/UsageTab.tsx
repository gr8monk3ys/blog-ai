'use client'
import type { KBStatsWithLimits } from '../../../types/knowledge'
import { FILE_TYPE_CONFIG, formatBytes } from '../../../types/knowledge'
import { TIER_DISPLAY, type UsageTier } from '../../../types/usage'
import { Meter } from '../../../components/ui/Meter'

interface UsageTabProps {
  stats: KBStatsWithLimits | null
}

function UsageBar({
  current,
  max,
  label,
  formatValue,
}: {
  current: number
  max: number | null
  label: string
  formatValue: (n: number) => string
}) {
  const isUnlimited = max == null
  const percentage = isUnlimited ? 0 : max > 0 ? (current / max) * 100 : 0
  const barColor =
    percentage >= 90 ? 'bg-destructive' : percentage >= 70 ? 'bg-warning' : 'bg-foreground'

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        {isUnlimited ? (
          <span className="font-medium text-foreground">
            {formatValue(current)} / Unlimited
          </span>
        ) : (
          <span className="font-medium text-foreground">
            {formatValue(current)} / {formatValue(max)}
          </span>
        )}
      </div>
      {!isUnlimited && (
        <Meter value={percentage} fill={barColor} />
      )}
    </div>
  )
}

export default function UsageTab({ stats }: UsageTabProps) {
  if (!stats) {
    return (
      <div className="py-6 text-lg text-muted-foreground">
        <p>Unable to load usage data.</p>
      </div>
    )
  }

  const limits = stats.tier_limits
  const tier = (limits?.tier || 'free') as UsageTier
  const tierDisplay = TIER_DISPLAY[tier] || TIER_DISPLAY.free

  const docPercentage =
    limits?.max_documents != null && limits.max_documents > 0
      ? (limits.current_documents / limits.max_documents) * 100
      : 0
  const storagePercentage =
    limits?.max_storage_bytes != null && limits.max_storage_bytes > 0
      ? (limits.current_storage_bytes / limits.max_storage_bytes) * 100
      : 0

  const showWarning = docPercentage >= 80 || storagePercentage >= 80
  const showCritical = docPercentage >= 100 || storagePercentage >= 100
  const showUpgradeCTA = tier === 'free' || tier === 'starter'

  return (
    <div className="space-y-6">
      <h2 className="text-card-title">{tierDisplay.name} plan</h2>

      {/* Warning banners */}
      {showCritical && (
        <div className="px-4 py-3 rounded-xs border-l-4 border-destructive bg-destructive-muted text-sm text-destructive">
          You’ve reached your plan limits. Upgrade to continue uploading documents.
        </div>
      )}
      {showWarning && !showCritical && (
        <div className="notice">
          You’re approaching your plan limits. Consider upgrading for more capacity.
        </div>
      )}

      {/* Usage bars */}
      {limits && (
        <div className="sheet space-y-4 p-4">
          <UsageBar
            current={limits.current_documents}
            max={limits.max_documents}
            label="Documents"
            formatValue={(n) => String(n)}
          />
          <UsageBar
            current={limits.current_storage_bytes}
            max={limits.max_storage_bytes}
            label="Storage"
            formatValue={formatBytes}
          />
        </div>
      )}

      {/* Type breakdown */}
      {Object.keys(stats.documents_by_type).length > 0 && (
        <div className="sheet p-4">
          <h3 className="text-sm font-medium text-foreground mb-3">
            By file type
          </h3>
          <p>
            {Object.entries(stats.documents_by_type)
              .map(([type, count]) => `${count} ${FILE_TYPE_CONFIG[type]?.label || type.toUpperCase()}`)
              .join(', ')}
          </p>
        </div>
      )}

      {/* Upgrade CTA */}
      {showUpgradeCTA && (
        <div className="sheet p-4">
          <h3 className="text-sm font-semibold text-foreground mb-1">
            Need more room?
          </h3>
          <p className="text-sm text-muted-foreground mb-3">
            {tier === 'free'
              ? 'Upgrade to Starter for 20 documents and 50MB storage, or Pro for unlimited.'
              : 'Upgrade to Pro for unlimited documents and storage.'}
          </p>
          <a
            href="/pricing"
            className="cta-primary px-4 py-2 text-sm rounded-xs"
          >
            See plans
          </a>
        </div>
      )}
    </div>
  )
}
