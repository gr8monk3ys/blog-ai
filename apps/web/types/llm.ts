/**
 * Types for LLM provider selection in the UI.
 */

export type LlmProviderType = 'openai' | 'anthropic' | 'gemini'

export interface LlmFeatureFlags {
  /** Image generation needs an OpenAI or Stability AI key. */
  image_generation: boolean
  /** The knowledge base needs an embeddings key (OpenAI, Voyage or Cohere). */
  knowledge_base: boolean
  /** Web research needs a SERP, Tavily or Metaphor key. Absent on older backends. */
  web_research?: boolean
  /** The SEO pass scores a draft against Google's results, which needs a SerpApi key. */
  seo_optimization?: boolean
  /** The fact check looks claims up with web research. */
  fact_check?: boolean
}

export interface LlmConfig {
  default_provider: LlmProviderType | null
  available_providers: LlmProviderType[]
  models?: Partial<Record<LlmProviderType, string>>
  /** Absent on older backends; treat missing as "unknown", not "off". */
  features?: LlmFeatureFlags
}

