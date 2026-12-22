import { formatNumber } from '@/lib/format'
import { Meter } from '../ui/Meter'

export interface RankedRow {
  id: string
  label: string
  count: number
  /** Share of all generations, 0 to 100. */
  percentage: number
}

/**
 * A ranked list with bars: longest first, the count and share printed at the
 * end of the row, one ink for every bar because the label already says which
 * is which.
 */
export default function BarChart({
  rows,
  title,
  loading = false,
  maxBars = 8,
}: {
  rows: RankedRow[]
  title: string
  loading?: boolean
  maxBars?: number
}): React.ReactElement {
  const shown = rows.slice(0, maxBars)
  const max = Math.max(...shown.map((row) => row.count), 1)

  return (
    <section className="sheet p-5 sm:p-6">
      <h2 className="text-card-title">{title}</h2>
      {loading ? (
        <div className="mt-6 space-y-5" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((n) => (
            <div key={n} className="h-8 animate-pulse bg-muted" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <p className="mt-4 text-muted-foreground">Nothing generated in this period.</p>
      ) : (
        <ol className="mt-5 space-y-4">
          {shown.map((row) => (
            <li key={row.id}>
              <div className="mb-1.5 flex items-baseline justify-between gap-4">
                <span className="truncate font-medium">{row.label}</span>
                <span className="shrink-0 tabular-nums">
                  <strong>{formatNumber(row.count)}</strong>
                  <span className="ml-2 inline-block w-14 text-right text-muted-foreground">
                    {formatNumber(row.percentage, 1)}%
                  </span>
                </span>
              </div>
              <Meter value={(row.count / max) * 100} className="h-2.5 bg-muted" />
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
