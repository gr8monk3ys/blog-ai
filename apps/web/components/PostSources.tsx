import { Fragment } from 'react'
import type { SourceCitation } from '../types/content'

const sourceAnchor = (id: number): string => `source-${id}`

/** Text whose [1] markers link to that source in the list below the post. */
export function CitedText({
  text,
  sources,
}: {
  text: string
  sources: SourceCitation[]
}): React.ReactElement {
  const known = new Set(sources.map((source) => source.id))
  // Splitting on a group keeps it: every odd piece is the number of a marker.
  return (
    <>
      {text.split(/\[(\d+)\]/).map((piece, index) => {
        if (index % 2 === 0) return <Fragment key={index}>{piece}</Fragment>
        if (!known.has(Number(piece))) return `[${piece}]`
        return (
          <a
            key={index}
            href={`#${sourceAnchor(Number(piece))}`}
            aria-label={`Source ${piece}`}
            className="underline underline-offset-4 hover:decoration-mark"
          >
            [{piece}]
          </a>
        )
      })}
    </>
  )
}

/** The pages the post cites, numbered as in its text. */
export function PostSources({ sources }: { sources: SourceCitation[] }): React.ReactElement | null {
  if (sources.length === 0) return null
  return (
    <section aria-labelledby="sources-heading" className="mt-10 max-w-[68ch] border-t border-border pt-6">
      <h3 id="sources-heading" className="text-section-title">
        Sources
      </h3>
      <ol className="mt-4 space-y-3">
        {sources.map(({ id, title, url }) => (
          <li key={id} id={sourceAnchor(id)} className="flex scroll-mt-24 gap-3">
            <span className="shrink-0 tabular-nums">[{id}]</span>
            {/^https?:\/\//i.test(url) ? (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 break-words underline underline-offset-4 hover:decoration-mark"
              >
                {title}
              </a>
            ) : (
              <span className="min-w-0 break-words">{title}</span>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
