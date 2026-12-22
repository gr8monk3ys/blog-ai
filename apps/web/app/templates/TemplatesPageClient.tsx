'use client'

import Link from 'next/link'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import TemplateGrid from '../../components/templates/TemplateGrid'

export default function TemplatesPageClient() {
  return (
    <AppShell
      top={
        <PageTop
          title="Templates"
          lead="Each one opens a tool with the form already filled in. Change what you like, then write."
        />
      }
    >
      <TemplateGrid />
      <p className="mt-14 border-t-2 border-foreground pt-5 text-lg">
        Want your own? Fill in any{' '}
        <Link href="/tools" className="font-semibold underline underline-offset-4">
          tool
        </Link>{' '}
        and save the form as a template.
      </p>
    </AppShell>
  )
}
