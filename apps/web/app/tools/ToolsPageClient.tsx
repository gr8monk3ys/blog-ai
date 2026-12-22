'use client'

import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import ToolGrid from '../../components/tools/ToolGrid'

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'support@lscaturchio.xyz'

export default function ToolsPageClient() {
  return (
    <AppShell
      top={
        <PageTop
          title="AI Writing Tools"
          lead="One short form for each kind of writing. Pick what you need to write today."
        />
      }
    >
      {/* ToolGrid reads ?category= itself, hydration-safely (reading window
          during render here made server and client HTML differ). */}
      <ToolGrid />
      <p className="mt-14 border-t-2 border-foreground pt-5 text-lg">
        Missing something?{' '}
        <a
          href={`mailto:${SUPPORT_EMAIL}?subject=Tool%20Request`}
          className="font-semibold underline underline-offset-4"
        >
          Ask for a tool
        </a>
        .
      </p>
    </AppShell>
  )
}
