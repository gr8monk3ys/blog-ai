import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

/**
 * What /knowledge shows once its feature flag is on. The Playwright journey
 * runs with the flag off (the page is a 404 there, e2e/knowledge.spec.ts), so
 * the page itself is checked here.
 */
vi.mock('../../components/AppShell', () => ({
  default: ({ top, children }: { top: React.ReactNode; children: React.ReactNode }) => (
    <main>
      {top}
      {children}
    </main>
  ),
}))
vi.mock('../../hooks/useLlmConfig', () => ({ useLlmConfig: () => ({ features: null }) }))
vi.mock('../../lib/api', () => ({
  API_ENDPOINTS: { knowledge: { documents: '/kb/documents', stats: '/kb/stats' } },
  apiFetch: vi.fn(async (url: string) => (url === '/kb/documents' ? { documents: [] } : null)),
}))

import KnowledgePage from '../../app/knowledge/KnowledgePage'

describe('KnowledgePage', () => {
  it('shows the title, the upload area and the empty state', async () => {
    render(<KnowledgePage />)

    expect(screen.getByRole('heading', { name: /knowledge base/i })).toBeInTheDocument()
    expect(await screen.findByText(/no documents yet/i)).toBeInTheDocument()
    expect(screen.getByText(/click to upload/i)).toBeInTheDocument()
    expect(screen.getByText(/PDF, DOCX, TXT, or MD/i)).toBeInTheDocument()
  })
})
