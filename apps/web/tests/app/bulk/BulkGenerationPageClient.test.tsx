import { fromPartial } from '@total-typescript/shoehorn'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import BulkGenerationPageClient from '@/app/bulk/BulkGenerationPageClient'

/**
 * Characterization net for the bulk generation page ahead of the planned
 * hook/JSX split (docs/REMEDIATION_PLAN.md Phase 3.1): pins the interactive
 * shell — empty state, adding/removing topic rows, and the provider/strategy
 * controls — so extractions can be verified against unchanged behavior.
 */

vi.mock('framer-motion', () => {
  const passthrough = (tag: string) =>
    function MockMotion({ children, ...props }: Record<string, unknown>) {
      const Tag = tag as keyof JSX.IntrinsicElements
      void props
      return <Tag>{children as React.ReactNode}</Tag>
    }
  return {
    m: new Proxy({}, { get: (_t, prop: string) => passthrough(prop) }),
    motion: new Proxy({}, { get: (_t, prop: string) => passthrough(prop) }),
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  }
})

vi.mock('../../../components/SiteHeader', () => ({
  default: () => <header data-testid="site-header" />,
}))
vi.mock('../../../components/SiteFooter', () => ({
  default: () => <footer data-testid="site-footer" />,
}))

vi.mock('../../../components/UsageIndicator', () => ({
  default: () => <div data-testid="usage-indicator" />,
  useUsageCheck: () => ({
    canGenerate: true,
    remaining: null,
    loading: false,
    checkUsage: vi.fn().mockResolvedValue({ allowed: true, message: null }),
  }),
}))

const { llmFeatures } = vi.hoisted(() => {
  const llmFeatures: { current: Record<string, boolean> | null } = { current: null }
  return { llmFeatures }
})

vi.mock('../../../hooks/useLlmConfig', () => ({
  useLlmConfig: () => ({
    config: null,
    availableProviders: ['openai', 'anthropic', 'gemini'],
    defaultProvider: 'openai',
    features: llmFeatures.current,
  }),
}))

describe('BulkGenerationPageClient', () => {
  afterEach(() => vi.unstubAllEnvs())

  beforeEach(() => {
    vi.mocked(global.fetch).mockReset()
    vi.mocked(global.fetch).mockResolvedValue(fromPartial<Response>({
      ok: true,
      json: async () => ({}),
    }))
  })

  it('renders the empty state with CSV/manual guidance', () => {
    render(<BulkGenerationPageClient />)
    expect(
      screen.getByText(/upload a csv or add topics manually/i)
    ).toBeInTheDocument()
  })

  it('adds a topic row when Add Topic is clicked', () => {
    render(<BulkGenerationPageClient />)
    expect(screen.queryAllByPlaceholderText(/enter topic/i)).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: /add topic/i }))
    expect(screen.getAllByPlaceholderText(/enter topic/i)).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: /add topic/i }))
    expect(screen.getAllByPlaceholderText(/enter topic/i)).toHaveLength(2)
  })

  it('edits a topic value through the input', () => {
    render(<BulkGenerationPageClient />)
    fireEvent.click(screen.getByRole('button', { name: /add topic/i }))
    const input = screen.getByPlaceholderText(/enter topic/i)
    fireEvent.change(input, { target: { value: 'AI in Healthcare' } })
    expect(input).toHaveValue('AI in Healthcare')
  })

  it('switches web research off, with the reason, when the server can not run it', () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_WEB_RESEARCH', 'true')
    llmFeatures.current = { web_research: false }
    render(<BulkGenerationPageClient />)
    llmFeatures.current = null

    const research = screen.getByRole('checkbox', { name: /use web research/i })
    expect(research).toBeDisabled()
    expect(research).toHaveAccessibleDescription('Web research isn’t set up on this server.')
    expect(screen.getByRole('checkbox', { name: /proofread each draft/i })).toBeEnabled()
  })

  it('shows the provider strategy options', () => {
    render(<BulkGenerationPageClient />)
    expect(screen.getByText(/single provider/i)).toBeInTheDocument()
    expect(screen.getByText(/round robin/i)).toBeInTheDocument()
  })

  it('renders header and footer stubs (page shell intact)', () => {
    render(<BulkGenerationPageClient />)
    expect(screen.getByTestId('site-header')).toBeInTheDocument()
    expect(screen.getByTestId('site-footer')).toBeInTheDocument()
  })
})

describe('BulkGenerationPageClient web research', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  beforeEach(() => {
    vi.mocked(global.fetch).mockReset()
    vi.mocked(global.fetch).mockResolvedValue(fromPartial<Response>({
      ok: true,
      json: async () => ({}),
    }))
  })

  it('does not offer web research when this deployment has no research keys', () => {
    // Every draft in the batch would fail with ResearchError.
    vi.stubEnv('NEXT_PUBLIC_FEATURE_WEB_RESEARCH', '')
    render(<BulkGenerationPageClient />)
    expect(screen.queryByRole('checkbox', { name: /use web research/i })).toBeNull()
    expect(screen.getByRole('checkbox', { name: /proofread each draft/i })).toBeInTheDocument()
  })

  it('offers web research once the flag is on', () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_WEB_RESEARCH', 'true')
    render(<BulkGenerationPageClient />)
    expect(screen.getByRole('checkbox', { name: /use web research/i })).toBeInTheDocument()
  })
})

describe('BulkGenerationPageClient internal costs', () => {
  // The page showed our API spend in dollars ("Estimated cost $0.1200",
  // "Cost so far") and model names from the API's cost table ("GPT-4") that
  // are not what runs. A customer pays for a plan, not per token.
  beforeEach(() => {
    vi.mocked(global.fetch).mockReset()
    vi.mocked(global.fetch).mockResolvedValue(fromPartial<Response>({
      ok: true,
      json: async () => ({
        estimated_cost_usd: 0.12,
        estimated_input_tokens: 500,
        estimated_output_tokens: 3000,
        cost_breakdown: { openai: 0.12 },
        provider_recommendations: [
          { provider: 'openai', display_name: 'GPT-4', estimated_cost: 0.12, input_cost: 0.01, output_cost: 0.11 },
          { provider: 'anthropic', display_name: 'Claude 3.5 Sonnet', estimated_cost: 0.08, input_cost: 0.01, output_cost: 0.07 },
        ],
        confidence: 0.8,
      }),
    }))
  })

  it('shows no dollar cost or model name for a batch', async () => {
    const { container } = render(<BulkGenerationPageClient />)
    fireEvent.click(screen.getByRole('button', { name: /add topic/i }))
    fireEvent.change(screen.getByPlaceholderText(/enter topic/i), {
      target: { value: 'Sourdough for beginners' },
    })

    // Longer than the old estimate's 400 ms debounce.
    await new Promise((resolve) => setTimeout(resolve, 600))

    expect(container.textContent).not.toMatch(/\$|GPT-4|Claude 3\.5|estimated cost/i)
    for (const option of screen.getAllByRole('option')) {
      expect(option.textContent).not.toMatch(/\$/)
    }
  })
})
