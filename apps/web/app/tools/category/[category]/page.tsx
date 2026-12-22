import Link from 'next/link'
import AppShell from '../../../../components/AppShell'
import { PageTop } from '../../../../components/PageTop'
import { EmptyState } from '../../../../components/ui/EmptyState'
import ToolCard from '../../../../components/tools/ToolCard'
import { notFound } from 'next/navigation'
import {
  TOOL_CATEGORIES,
  SAMPLE_TOOLS,
  type Tool,
  type ToolCategory,
} from '../../../../types/tools'
import { MAX_TOOLS_PER_REQUEST, toolsApi, toFrontendTools } from '../../../../lib/tools-api'

interface CategoryPageProps {
  params: Promise<{ category: string }>
}

const CATEGORY_ORDER: ToolCategory[] = [
  'blog',
  'seo',
  'email',
  'social-media',
  'business',
  'naming',
  'video',
  'rewriting',
]

export async function generateMetadata({ params }: CategoryPageProps) {
  const { category } = await params
  const categoryId = normalizeCategoryParam(category)
  if (!(categoryId in TOOL_CATEGORIES)) return {}

  const categoryInfo = TOOL_CATEGORIES[categoryId]
  return {
    // The layout's title template already appends "| Blog AI".
    title: `${categoryInfo.name} Tools`,
    description: `Browse ${categoryInfo.name.toLowerCase()} tools to generate content at scale.`,
    alternates: { canonical: `/tools/category/${categoryId}` },
  }
}

export default async function ToolCategoryPage({ params }: CategoryPageProps) {
  const { category } = await params
  const categoryId = normalizeCategoryParam(category)

  if (!(categoryId in TOOL_CATEGORIES)) {
    notFound()
  }

  const categoryInfo = TOOL_CATEGORIES[categoryId]
  const tools = await loadTools(categoryId)

  return (
    <AppShell
      top={
        <PageTop
          back={{ href: '/tool-directory', label: 'Back to directory' }}
          title={`${categoryInfo.name} Tools`}
          lead={`${categoryInfo.description}.`}
        />
      }
    >
      {tools.length === 0 ? (
        <EmptyState title="No tools here yet">
          Try one of the other categories below.
        </EmptyState>
      ) : (
        <ul className="border-t-2 border-foreground md:grid md:grid-cols-2 md:gap-x-12">
          {tools.map((tool) => (
            <ToolCard key={tool.id} tool={tool} headingLevel={2} />
          ))}
        </ul>
      )}

      <nav className="mt-14 border-t-2 border-foreground pt-4" aria-label="Related categories">
        <h2 className="text-card-title">Other kinds of writing</h2>
        <ul className="mt-2 flex flex-wrap gap-x-6">
          {CATEGORY_ORDER.filter((id) => id !== categoryId).map((id) => (
            <li key={id}>
              <Link href={`/tools/category/${id}`} className="label-link">
                {TOOL_CATEGORIES[id].name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </AppShell>
  )
}

function normalizeCategoryParam(category: string): ToolCategory {
  const normalized = decodeURIComponent(category).trim().toLowerCase().replace(/_/g, '-')
  return normalized as ToolCategory
}

async function loadTools(category: ToolCategory): Promise<Tool[]> {
  try {
    const response = await toolsApi.listTools({
      category,
      limit: MAX_TOOLS_PER_REQUEST,
      include_premium: true,
      include_beta: true,
    })
    const tools = toFrontendTools(response.tools || [])
    return tools.length > 0 ? tools : SAMPLE_TOOLS.filter((tool) => tool.category === category)
  } catch {
    return SAMPLE_TOOLS.filter((tool) => tool.category === category)
  }
}
