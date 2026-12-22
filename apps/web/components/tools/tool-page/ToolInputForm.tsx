'use client'

import BrandVoiceSelector from '../../brand/BrandVoiceSelector'
import AdvancedOptions from './AdvancedOptions'
import { getInputLabel, getInputPlaceholder } from './utils'
import { TONE_OPTIONS } from './types'
import type { Tool } from '../../../types/tools'
import type { BrandProfile } from '../../../types/brand'
import type { LlmProviderType } from '../../../types/llm'

interface ToolInputFormProps {
  tool: Tool
  inputText: string
  onInputTextChange: (value: string) => void
  tone: string
  onToneChange: (value: string) => void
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
  brandVoiceEnabled: boolean
  onBrandVoiceEnabledChange: (value: boolean) => void
  selectedBrandProfile: BrandProfile | null
  onSelectedBrandProfileChange: (value: BrandProfile | null) => void
  loading: boolean
  onSubmit: (e: React.FormEvent) => void
}

/** What to write, and how. The rarely needed settings fold away under it. */
export default function ToolInputForm({
  tool,
  inputText,
  onInputTextChange,
  tone,
  onToneChange,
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
  brandVoiceEnabled,
  onBrandVoiceEnabledChange,
  selectedBrandProfile,
  onSelectedBrandProfileChange,
  loading,
  onSubmit,
}: ToolInputFormProps) {
  return (
    <form onSubmit={onSubmit} className="sheet space-y-5 p-5 sm:p-6">
      <div>
        <label htmlFor="input" className="block font-semibold">
          {getInputLabel(tool)}
        </label>
        <textarea
          name="input"
          autoComplete="off"
          id="input"
          value={inputText}
          onChange={(e) => onInputTextChange(e.target.value)}
          rows={6}
          className="input-field mt-2 block w-full rounded-xs px-3 py-2.5 text-base"
          placeholder={getInputPlaceholder(tool)}
          required
        />
      </div>

      <div>
        <label htmlFor="tone" className="block font-semibold">
          Tone
        </label>
        <select
          name="tone"
          id="tone"
          value={tone}
          onChange={(e) => onToneChange(e.target.value)}
          className="input-field mt-2 block h-11 w-full rounded-xs px-3 text-base"
        >
          {TONE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <BrandVoiceSelector
        enabled={brandVoiceEnabled}
        onEnabledChange={onBrandVoiceEnabledChange}
        selectedProfile={selectedBrandProfile}
        onProfileChange={onSelectedBrandProfileChange}
      />

      <AdvancedOptions
        useResearch={useResearch}
        onUseResearchChange={onUseResearchChange}
        generateVariations={generateVariations}
        onGenerateVariationsChange={onGenerateVariationsChange}
        variationCount={variationCount}
        onVariationCountChange={onVariationCountChange}
        keywords={keywords}
        onKeywordsChange={onKeywordsChange}
        providerType={providerType}
        availableProviders={availableProviders}
        onProviderTypeChange={onProviderTypeChange}
      />

      <button
        type="submit"
        disabled={loading || !inputText.trim()}
        className="cta-primary h-12 w-full rounded-xs text-base"
      >
        {loading ? 'Writing…' : 'Write it'}
      </button>
    </form>
  )
}
