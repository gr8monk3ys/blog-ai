import type { Tool } from '../../../types/tools'
import ToolCard from '../ToolCard'

/** Other tools of the same kind, under the work. */
export default function ToolSidebar({ relatedTools }: { relatedTools: Tool[] }) {
  if (relatedTools.length === 0) return null
  return (
    <section aria-labelledby="related-tools" className="sheet mt-12 px-5 pt-5 pb-2 sm:px-6">
      <h2 id="related-tools" className="text-card-title">
        Tools like this one
      </h2>
      <ul className="[&>li:last-child]:border-b-0 md:grid md:grid-cols-3 md:gap-x-8 md:[&>li]:border-b-0">
        {relatedTools.map((tool) => (
          <ToolCard key={tool.id} tool={tool} headingLevel={3} />
        ))}
      </ul>
    </section>
  )
}
