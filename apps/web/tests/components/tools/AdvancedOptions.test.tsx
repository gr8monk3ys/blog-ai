import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import AdvancedOptions from '../../../components/tools/tool-page/AdvancedOptions'

const props = {
  useResearch: false,
  onUseResearchChange: vi.fn(),
  generateVariations: false,
  onGenerateVariationsChange: vi.fn(),
  variationCount: 2,
  onVariationCountChange: vi.fn(),
  keywords: '',
  onKeywordsChange: vi.fn(),
  providerType: 'anthropic' as const,
  availableProviders: ['anthropic' as const],
  onProviderTypeChange: vi.fn(),
}

describe('AdvancedOptions web research', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('does not offer web research when this deployment has no research keys', () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_WEB_RESEARCH', '')
    render(<AdvancedOptions {...props} />)
    expect(screen.queryByLabelText(/use web research/i)).toBeNull()
    expect(screen.queryByText(/look things up on the web/i)).toBeNull()
    expect(screen.getByLabelText(/generate variations/i)).toBeInTheDocument()
  })

  it('offers web research once the flag is on', () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_WEB_RESEARCH', 'true')
    render(<AdvancedOptions {...props} />)
    expect(screen.getByLabelText(/use web research/i)).toBeInTheDocument()
  })
})
