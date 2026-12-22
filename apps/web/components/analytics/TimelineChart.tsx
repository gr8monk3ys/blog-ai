import type { TimelineDataPoint } from '../../types/analytics'
import { formatNumber } from '@/lib/format'

/**
 * Generations per day as columns standing on a baseline, with the busiest day
 * in red pencil and named under the title. The columns are drawn from zero,
 * so a quiet week looks quiet.
 */
export default function TimelineChart({
  data,
  title,
  loading = false,
}: {
  data: TimelineDataPoint[]
  title: string
  loading?: boolean
}): React.ReactElement {
  const max = Math.max(...data.map((d) => d.count), 0)
  const peak = max > 0 ? data.find((d) => d.count === max) : undefined
  const middle = data[Math.floor(data.length / 2)]

  return (
    <section className="sheet p-5 sm:p-6">
      <h2 className="text-card-title">{title}</h2>
      {loading ? (
        <div className="mt-6 h-56 animate-pulse bg-muted" aria-hidden="true" />
      ) : data.length === 0 ? (
        <p className="mt-4 text-muted-foreground">Nothing generated in this period.</p>
      ) : (
        <>
          {peak ? (
            <p className="mt-1 text-muted-foreground">
              Busiest on <span className="font-semibold text-mark">{peak.label ?? peak.date}</span>, with{' '}
              {formatNumber(max)}.
            </p>
          ) : null}
          <ol className="mt-6 flex h-56 items-end gap-px border-b-2 border-foreground sm:gap-1">
            {data.map((d) => (
              <li
                key={d.date}
                title={`${d.label ?? d.date}: ${formatNumber(d.count)}`}
                className={`min-w-0 flex-1 ${d === peak ? 'bg-mark' : 'bg-foreground'}`}
                style={{ height: max > 0 ? `${(d.count / max) * 100}%` : 0 }}
              >
                <span className="sr-only">
                  {d.label ?? d.date}: {formatNumber(d.count)}
                </span>
              </li>
            ))}
          </ol>
          <div aria-hidden="true" className="mt-2 flex justify-between text-sm text-muted-foreground">
            <span>{data[0]?.label}</span>
            {data.length > 2 ? <span>{middle?.label}</span> : null}
            <span>{data[data.length - 1]?.label}</span>
          </div>
        </>
      )}
    </section>
  )
}
