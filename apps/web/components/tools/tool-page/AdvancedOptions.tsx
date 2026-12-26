'use client'

import { Toggle } from '../../ui/Toggle'
import { features } from '../../../lib/features'
import type { LlmProviderType } from '../../../types/llm'

interface AdvancedOptionsProps {
  useResearch: boolean
  onUseResearchChange: (value: boolean) => void
  generateVariations: boolean
  onGenerateVariationsChange: (value: boolean) => void
  variationCount: number
  onVariationCountChange: (value: number) => void
  keywords: string
  onKeywordsChange: (value: string) => void
  providerType: LlmProviderType
  availableProviders: LlmProviderType[]
  onProviderTypeChange: (value: LlmProviderType) => void
}

/** Research, versions, keywords and the model, folded under one line. */
export default function AdvancedOptions({
  useResearch,
  onUseResearchChange,
  generateVariations,
  onGenerateVariationsChange,
  variationCount,
  onVariationCountChange,
  keywords,
  onKeywordsChange,
  providerType,
  availableProviders,
  onProviderTypeChange,
}: AdvancedOptionsProps) {
  return (
    <details className="group border-t border-border pt-4">
      <summary className="cursor-pointer font-semibold">More settings</summary>
      <div className="mt-4 space-y-5">
        {features.webResearch && (
          <div className="flex items-center justify-between gap-4">
            <span>Look things up on the web first</span>
            <Toggle checked={useResearch} onChange={onUseResearchChange} aria-label="Use web research" />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span>Write more than one version</span>
          <span className="flex items-center gap-3">
            {generateVariations && (
              <select
                name="variationCount"
                aria-label="How many versions"
                value={variationCount}
                onChange={(e) => onVariationCountChange(Number(e.target.value))}
                className="input-field h-9 rounded-xs px-2"
              >
                <option value={2}>2 versions</option>
                <option value={3}>3 versions</option>
              </select>
            )}
            <Toggle
              checked={generateVariations}
              onChange={onGenerateVariationsChange}
              aria-label="Generate variations"
            />
          </span>
        </div>

        <div>
          <label htmlFor="keywords" className="block font-semibold">
            Keywords to score against
          </label>
          <input
            name="keywords"
            autoComplete="off"
            type="text"
            id="keywords"
            value={keywords}
            onChange={(e) => onKeywordsChange(e.target.value)}
            aria-describedby="keywords-hint"
            className="input-field mt-2 block h-11 w-full rounded-xs px-3 text-base"
          />
          <p id="keywords-hint" className="mt-1 text-sm text-muted-foreground">
            Separate them with commas.
          </p>
        </div>

        <div>
          <label htmlFor="provider" className="block font-semibold">
            Model
          </label>
          <select
            name="provider"
            id="provider"
            value={providerType}
            onChange={(e) => onProviderTypeChange(e.target.value as LlmProviderType)}
            className="input-field mt-2 block h-11 w-full rounded-xs px-3 text-base"
            disabled={(availableProviders || []).length <= 1}
          >
            {(availableProviders || []).map((p) => (
              <option key={p} value={p}>
                {p === 'openai' ? 'OpenAI' : p === 'anthropic' ? 'Anthropic' : 'Gemini'}
              </option>
            ))}
          </select>
        </div>
      </div>
    </details>
  )
}
