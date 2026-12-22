import Link from 'next/link'
import type { Tool } from '../../types/tools'

export type HeadingLevel = 2 | 3 | 4 | 5 | 6

interface ToolCardProps {
  tool: Tool
  /** The row title's level, one below the heading the list sits under. */
  headingLevel?: HeadingLevel
}

/** One tool as a row in a list: its name, what it writes, and whether it is free. */
export default function ToolCard({ tool, headingLevel = 3 }: ToolCardProps) {
  const Heading = `h${headingLevel}` as const
  return (
    <li className="border-b border-border">
      {/* A tool workspace is behind sign-in: prefetching it for a signed-out
          visitor only follows a redirect to the sign-in host. */}
      <Link href={`/tools/${tool.slug}`} prefetch={false} className="group block py-4">
        <span className="flex flex-wrap items-baseline gap-x-3">
          <Heading className="text-subsection underline decoration-transparent decoration-2 underline-offset-4 group-hover:decoration-mark">
            {tool.name}
          </Heading>
          {tool.isFree ? <span className="text-sm font-semibold text-success">Free</span> : null}
        </span>
        <p className="mt-1 max-w-[65ch] text-muted-foreground">{tool.description}</p>
      </Link>
    </li>
  )
}
