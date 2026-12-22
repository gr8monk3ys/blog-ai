import Link from 'next/link'
import AppShell from '../../AppShell'
import { EmptyState } from '../../ui/EmptyState'

export default function ToolNotFound() {
  return (
    <AppShell>
      <EmptyState
        as="h1"
        title="Tool not found"
        action={
          <Link href="/tools" className="cta-primary h-12 rounded-xs px-6">
            See all tools
          </Link>
        }
      >
        There is no tool at this address. It may have been renamed.
      </EmptyState>
    </AppShell>
  )
}
