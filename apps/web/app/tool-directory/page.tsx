import Link from 'next/link'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import ToolGroups from '../../components/tools/ToolGroups'
import {
  TOOL_CATEGORIES,
  SAMPLE_TOOLS,
  type Tool,
  type ToolCategory,
} from '../../types/tools'
import { MAX_TOOLS_PER_REQUEST, toolsApi, toFrontendTools } from '../../lib/tools-api'

export const metadata = {
  title: 'Tool Directory',
  description:
    'Browse the complete directory of AI writing tools and templates to build scalable content.',
  alternates: { canonical: '/tool-directory' },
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

export default async function ToolDirectoryPage() {
  const tools = await loadTools()

  return (
    <AppShell
      top={
        <PageTop
          title="Browse Every AI Tool in One Place"
          lead={`All ${tools.length} tools, by the kind of writing they do.`}
        >
          <nav aria-label="Jump to category" className="mt-6">
            <ul className="flex flex-wrap gap-x-6">
              {CATEGORY_ORDER.map((category) => (
                <li key={category}>
                  <a href={`#${category}`} className="label-link">
                    {TOOL_CATEGORIES[category].name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </PageTop>
      }
    >
      <ToolGroups tools={tools} anchors />
      <p className="mt-14 border-t-2 border-foreground pt-5 text-lg">
        Looking for one in particular?{' '}
        <Link href="/tools" className="font-semibold underline underline-offset-4">
          Search the tools
        </Link>
        , or start from a{' '}
        <Link href="/templates" className="font-semibold underline underline-offset-4">
          template
        </Link>
        .
      </p>
    </AppShell>
  )
}

async function loadTools(): Promise<Tool[]> {
  try {
    const response = await toolsApi.listTools({
      limit: MAX_TOOLS_PER_REQUEST,
      include_premium: true,
      include_beta: true,
    })
    const tools = toFrontendTools(response.tools || [])
    return tools.length > 0 ? tools : SAMPLE_TOOLS
  } catch {
    return SAMPLE_TOOLS
  }
}
