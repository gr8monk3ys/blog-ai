import Link from 'next/link'
import ToolCard from './ToolCard'
import { type Tool, type ToolCategory, TOOL_CATEGORIES } from '../../types/tools'

/**
 * Tools listed under their category, like a contents page: the category in
 * the margin, its tools in two columns beside it. `anchors` makes
 * each section a jump target.
 */
export default function ToolGroups({
  tools,
  anchors = false,
}: {
  tools: Tool[]
  anchors?: boolean
}): React.ReactElement {
  const groups = (Object.keys(TOOL_CATEGORIES) as ToolCategory[])
    .map((id) => ({ id, tools: tools.filter((tool) => tool.category === id) }))
    .filter((group) => group.tools.length > 0)

  return (
    <div className="space-y-12">
      {groups.map(({ id, tools: inGroup }) => (
        <section
          key={id}
          id={anchors ? id : undefined}
          aria-labelledby={`${id}-tools`}
          className="grid scroll-mt-32 gap-x-10 border-t-2 border-foreground md:grid-cols-[13rem_1fr]"
        >
          <h2 id={`${id}-tools`} className="text-card-title pt-4">
            <Link href={`/tools/category/${id}`} className="ink-underline">
              {TOOL_CATEGORIES[id].name}
            </Link>
          </h2>
          <ul className="lg:grid lg:grid-cols-2 lg:gap-x-10">
            {inGroup.map((tool) => (
              <ToolCard key={tool.id} tool={tool} headingLevel={3} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
