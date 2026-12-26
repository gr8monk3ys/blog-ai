// Static option lists for the bulk generation page.
// Extracted from BulkGenerationPageClient.tsx to keep that component focused.

import type { ProviderStrategy, ExportFormat } from '../../types/bulk'
import type { LlmProviderType } from '../../types/llm'

export const TONE_OPTIONS = [
  { value: 'informative', label: 'Informative' },
  { value: 'conversational', label: 'Conversational' },
  { value: 'professional', label: 'Professional' },
  { value: 'friendly', label: 'Friendly' },
  { value: 'authoritative', label: 'Authoritative' },
  { value: 'technical', label: 'Technical' },
]

// Provider names only: what a provider costs us is not the customer's business.
export const PROVIDER_LABELS: Record<LlmProviderType, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
}

export const STRATEGY_OPTIONS: { value: ProviderStrategy; label: string; description: string }[] = [
  { value: 'single', label: 'Single Provider', description: 'Use one provider for all items' },
  { value: 'round_robin', label: 'Round Robin', description: 'Rotate through all providers' },
  { value: 'cost_optimized', label: 'Cost Optimized', description: 'Use cheapest provider available' },
  { value: 'quality_optimized', label: 'Quality Optimized', description: 'Use highest quality provider' },
]

export const EXPORT_OPTIONS: { value: ExportFormat; label: string }[] = [
  { value: 'json', label: 'JSON' },
  { value: 'csv', label: 'CSV' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'zip', label: 'ZIP (all files)' },
]
