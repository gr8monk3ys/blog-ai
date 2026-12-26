import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Toggle } from './ui/Toggle';
import { BlogGenerationOptions } from '../types/blog';
import { BlogGenerationResponse, ContentGenerationResponse } from '../types/content';
import { API_ENDPOINTS, ApiError, checkServerConnection, apiFetchWithRetry } from '../lib/api';
import { historyApi } from '../lib/history-api';
import { blogContentToPlainText } from '../lib/blog-text';
import { useUsageCheck } from './UsageIndicator';
import BrandVoiceSelector from './brand/BrandVoiceSelector'
import type { BrandProfile } from '../types/brand'
import type { LlmProviderType } from '../types/llm'
import { useLlmConfig } from '../hooks/useLlmConfig'
import { features } from '../lib/features'
import { usePlanFeature } from '../hooks/usePlanFeature'

interface ContentGeneratorProps {
  conversationId: string;
  initialTopic?: string;
  setContent: (content: ContentGenerationResponse) => void;
  setLoading: (loading: boolean) => void;
}

/** The body of a 429 the API sends when the plan's generation quota is used up. */
function quotaBody(err: unknown): { error?: unknown; error_code?: unknown } | null {
  const data = err instanceof ApiError ? err.data : undefined
  return data && typeof data === 'object' ? (data as { error?: unknown; error_code?: unknown }) : null
}

function isQuotaExceeded(err: unknown): boolean {
  return quotaBody(err)?.error_code === 'QUOTA_EXCEEDED'
}

function quotaMessage(err: unknown): string {
  const message = quotaBody(err)?.error
  return typeof message === 'string' && message
    ? message
    : 'You have used all the generations your plan includes for now.'
}

const LIMIT_REACHED =
  'You have reached your usage limit. Upgrade your plan to continue generating content.'

function useContentGeneratorView({ conversationId, initialTopic = '', setContent, setLoading }: ContentGeneratorProps) {
  const [topic, setTopic] = useState(initialTopic);
  const [keywords, setKeywords] = useState('');
  const [tone, setTone] = useState<BlogGenerationOptions['tone']>('informative');
  const [useResearch, setUseResearch] = useState(false);
  const [researchDepth, setResearchDepth] = useState<'basic' | 'deep' | 'comprehensive'>('basic');
  const [proofread, setProofread] = useState(true);
  const [humanize, setHumanize] = useState(true);
  const [seoOptimize, setSeoOptimize] = useState(false);
  const [factCheck, setFactCheck] = useState(false);
  const [brandVoiceEnabled, setBrandVoiceEnabled] = useState(false)
  const [selectedBrandProfile, setSelectedBrandProfile] = useState<BrandProfile | null>(null)
  const { availableProviders, defaultProvider } = useLlmConfig()
  const [providerType, setProviderType] = useState<LlmProviderType>(defaultProvider)
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<
    'auth' | 'forbidden' | 'rate-limit' | 'unavailable' | 'offline' | 'limit' | 'generic'
  >('generic');
  const [retryAfterSeconds, setRetryAfterSeconds] = useState<number | null>(null);

  const { checkUsage } = useUsageCheck();
  // SEO optimize and Fact check are Pro, like brand voice (require_pro_tier in
  // the API's routes/blog.py); 'brand_voice' is how /usage/features says Pro.
  const proLocked = usePlanFeature('brand_voice') === 'locked'

  const hasUserSelection = useRef(false)

  useEffect(() => {
    if (!hasUserSelection.current && defaultProvider) {
      setProviderType(defaultProvider)
    }
  }, [defaultProvider])

  // Mock blog post data for development or when server is not available
  const generateMockBlogPost = (): BlogGenerationResponse => {
    return {
      success: true,
      type: "blog",
      content: {
        title: topic || "How AI is Revolutionizing Content Creation",
        description: `A comprehensive look at how artificial intelligence is transforming the way we create and consume content in ${new Date().getFullYear()}.`,
        date: new Date().toISOString(),
        image: "https://example.com/ai-content-creation.jpg",
        tags: keywords.split(',').map(k => k.trim()).filter(k => k) || ["AI", "Content Creation", "Marketing"],
        sections: [
          {
            title: "Introduction",
            subtopics: [
              {
                title: "",
                content: "Artificial intelligence has rapidly evolved from a futuristic concept to a practical tool that’s reshaping industries across the globe. In the realm of content creation and marketing, AI technologies are not just supplementing human efforts—they’re revolutionizing the entire process from ideation to distribution. This transformation is enabling businesses and creators to produce more engaging, personalized, and effective content at unprecedented scale and speed."
              }
            ]
          },
          {
            title: "The Current State of AI in Content Creation",
            subtopics: [
              {
                title: "",
                content: "Today’s AI tools can generate blog posts, social media updates, email newsletters, and even video scripts with minimal human input. Natural Language Processing (NLP) models like GPT-4 can produce human-like text that’s increasingly difficult to distinguish from content written by people. These advancements have democratized content creation, allowing smaller businesses and individual creators to compete with larger organizations that have traditionally had more resources for content production."
              }
            ]
          },
          {
            title: "AI-Powered Content Personalization",
            subtopics: [
              {
                title: "",
                content: "One of the most significant impacts of AI on marketing is the ability to deliver highly personalized content at scale. Machine learning algorithms can analyze user behavior, preferences, and engagement patterns to tailor content for specific audience segments or even individual users. This level of personalization was previously impossible to achieve manually, but AI makes it not only possible but efficient and cost-effective."
              }
            ]
          },
          {
            title: "Challenges and Ethical Considerations",
            subtopics: [
              {
                title: "",
                content: "Despite its benefits, AI-generated content raises important questions about authenticity, creativity, and the role of human writers. There are concerns about potential biases in AI systems, copyright issues with AI-generated work, and the impact on employment in creative industries. Finding the right balance between automation and human creativity remains a challenge that content marketers must navigate carefully."
              }
            ]
          },
          {
            title: "Conclusion",
            subtopics: [
              {
                title: "",
                content: "AI is undeniably transforming content creation and marketing, offering unprecedented opportunities for efficiency, personalization, and scale. While it won’t replace human creativity entirely, it’s becoming an essential tool in the modern marketer’s arsenal. Organizations that successfully integrate AI into their content strategies—while maintaining human oversight and creative direction—will be best positioned to thrive in this new era of content marketing."
              }
            ]
          },
          {
            title: "Frequently Asked Questions",
            subtopics: [
              {
                title: "Can AI completely replace human content creators?",
                content: "While AI can generate impressive content, it currently works best as a collaborative tool with human oversight. Human creativity, emotional intelligence, and cultural understanding remain difficult to replicate. The most effective approach is typically a hybrid model where AI handles routine content generation and humans provide strategic direction, editing, and creative input."
              },
              {
                title: "How can small businesses leverage AI for content marketing?",
                content: "Small businesses can use AI tools to scale their content production, analyze competitor content, generate ideas, and optimize existing content for SEO. Many affordable AI writing assistants, content generators, and analytics platforms are now available that don’t require technical expertise to use."
              },
              {
                title: "What skills should content marketers develop in the age of AI?",
                content: "Content marketers should focus on developing skills that complement AI capabilities, such as strategic thinking, brand storytelling, emotional intelligence, ethical judgment, and the ability to effectively prompt and direct AI tools. Understanding how to review and edit AI-generated content is also becoming increasingly important."
              }
            ]
          }
        ]
      }
    };
  };

  // The post is already on screen, so a failed save must not look like a failed generation.
  const saveToHistory = async (post: BlogGenerationResponse['content'], startedAt: number) => {
    try {
      await historyApi.saveGeneration({
        tool_id: 'blog-post-generator',
        tool_name: 'Blog Post Generator',
        title: post.title,
        inputs: { topic, keywords, tone },
        output: blogContentToPlainText(post),
        provider: providerType,
        execution_time_ms: Date.now() - startedAt,
      })
    } catch (err) {
      console.error('Failed to save to history:', err)
    }
  }

  const showAndSave = (data: BlogGenerationResponse, startedAt: number) => {
    if (!data.success) {
      throw new Error((data as unknown as Record<string, unknown>).detail as string || 'Failed to generate content');
    }
    setContent(data);
    void saveToHistory(data.content, startedAt);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setErrorKind('generic');
    setRetryAfterSeconds(null);

    try {
      if (brandVoiceEnabled && !selectedBrandProfile) {
        setError('Select a brand profile (or disable Brand Voice) to continue.')
        setLoading(false)
        return
      }

      // Check usage limit before generating
      const usage = await checkUsage();
      if (!usage.allowed) {
        setErrorKind('limit');
        setError(usage.message ?? LIMIT_REACHED);
        setLoading(false);
        return;
      }

      // Check if server is running
      const isServerConnected = await checkServerConnection();

      if (!isServerConnected) {
        // In production, never fall back to mock output.
        if (process.env.NODE_ENV === 'production') {
          setErrorKind('offline')
          throw new Error('Unable to connect to the server. Please check your connection and try again.');
        }

        // Use mock data in development if server is not running
        setTimeout(() => {
          setContent(generateMockBlogPost());
          setLoading(false);
        }, 3000); // Simulate generation delay
        return;
      }

      // Server is running, make the real request with retry for transient failures
      const startedAt = Date.now();
      const data = await apiFetchWithRetry<BlogGenerationResponse>(
        API_ENDPOINTS.generateBlog,
        {
          method: 'POST',
          body: JSON.stringify({
            topic,
            keywords: keywords.split(',').map(k => k.trim()).filter(k => k),
            tone,
            research: useResearch,
            research_depth: useResearch ? researchDepth : undefined,
            provider_type: providerType,
            proofread,
            humanize,
            seo_optimize: seoOptimize && !proLocked,
            fact_check: factCheck && !proLocked,
            conversation_id: conversationId,
            ...(brandVoiceEnabled && selectedBrandProfile?.id
              ? { brand_profile_id: selectedBrandProfile.id }
              : {}),
          }),
        }
      );

      showAndSave(data, startedAt);
    } catch (err) {
      console.error('Error generating content:', err);
      const status = err instanceof ApiError ? err.status : undefined

      if (status === 401) {
        setErrorKind('auth')
        setError('Please sign in to generate content.')
      } else if (status === 403) {
        setErrorKind('forbidden')
        setError('This feature requires a Pro plan.')
      } else if (status === 429 && isQuotaExceeded(err)) {
        // A used-up plan quota is also a 429; waiting a moment won't help.
        setErrorKind('limit')
        setError(quotaMessage(err))
      } else if (status === 429) {
        setErrorKind('rate-limit')
        // Try to parse Retry-After header from the error data
        const retryData = err instanceof ApiError ? err.data : undefined
        const retryAfter =
          retryData && typeof retryData === 'object'
            ? (retryData as Record<string, unknown>).retry_after
            : undefined
        const seconds = typeof retryAfter === 'number' ? retryAfter : null
        setRetryAfterSeconds(seconds)
        setError(
          seconds
            ? `You have hit the rate limit. Please wait ${seconds} seconds before trying again.`
            : 'You have hit the rate limit. Please wait a moment before trying again.'
        )
      } else if (status === 503) {
        setErrorKind('unavailable')
        setError('The generation service is temporarily unavailable. Please try again in a moment.')
      } else if (
        err instanceof TypeError &&
        err.message.toLowerCase().includes('fetch')
      ) {
        setErrorKind('offline')
        setError('Unable to connect to the server. Please check your connection and try again.')
      } else {
        setErrorKind('generic')
        setError(err instanceof Error ? err.message : 'Failed to generate content. Please try again.')
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h2 className="sr-only">Blog Post Generator</h2>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <label htmlFor="topic" className="block text-card-title">
            What would you like to write about?
          </label>
          <input
            name="topic"
            autoComplete="off"
            type="text"
            id="topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="input-field mt-3 block h-14 w-full rounded-xs px-4 text-lg"
            required
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label htmlFor="keywords" className="block font-semibold">
              Keywords (comma separated)
            </label>
            <input
              name="keywords"
              autoComplete="off"
              type="text"
              id="keywords"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              className="input-field mt-2 block w-full rounded-xs h-11 px-3 text-base"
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
              onChange={(e) => setTone(e.target.value as BlogGenerationOptions['tone'])}
              className="input-field mt-2 block w-full rounded-xs h-11 px-3 text-base"
            >
              <option value="informative">Informative</option>
              <option value="conversational">Conversational</option>
              <option value="professional">Professional</option>
              <option value="friendly">Friendly</option>
              <option value="authoritative">Authoritative</option>
              <option value="technical">Technical</option>
            </select>
          </div>

          <div>
            <label htmlFor="provider" className="block font-semibold">
              Model Provider
            </label>
            <select
              name="provider"
              id="provider"
              value={providerType}
              onChange={(e) => {
                hasUserSelection.current = true
                setProviderType(e.target.value as LlmProviderType)
              }}
              className="input-field mt-2 block w-full rounded-xs h-11 px-3 text-base"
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

        <fieldset className="border-t border-border pt-5">
          <legend className="sr-only">Extra passes</legend>
          <div className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
            {features.webResearch && (
              <div className="flex items-center justify-between gap-3">
                <span id="research-label">Use web research</span>
                <span className="flex items-center gap-3">
                  {useResearch && (
                    <select
                      name="researchDepth"
                      aria-label="How deep to research"
                      value={researchDepth}
                      onChange={(e) => setResearchDepth(e.target.value as 'basic' | 'deep' | 'comprehensive')}
                      className="input-field h-9 rounded-xs px-2"
                    >
                      <option value="basic">Basic</option>
                      <option value="deep">Deep</option>
                      <option value="comprehensive">Comprehensive</option>
                    </select>
                  )}
                  <Toggle checked={useResearch} onChange={setUseResearch} aria-label="Enable web research" />
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <span id="proofread-label">Proofread content</span>
              <Toggle checked={proofread} onChange={setProofread} aria-label="Enable proofreading" />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span id="humanize-label">Humanize content</span>
              <Toggle checked={humanize} onChange={setHumanize} aria-label="Enable content humanization" />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span id="seo-label">
                SEO optimize
                {proLocked && <span className="ml-2 text-sm text-muted-foreground">Pro</span>}
              </span>
              <Toggle
                checked={seoOptimize && !proLocked}
                onChange={setSeoOptimize}
                disabled={proLocked}
                aria-label="Enable SEO optimization"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span id="fact-check-label">
                Fact check
                {proLocked && <span className="ml-2 text-sm text-muted-foreground">Pro</span>}
              </span>
              <Toggle
                checked={factCheck && !proLocked}
                onChange={setFactCheck}
                disabled={proLocked}
                aria-label="Enable fact checking"
              />
            </div>
          </div>
          {proLocked && (
            <p className="mt-3 text-sm text-muted-foreground">
              SEO optimize and Fact check come with the{' '}
              <Link href="/pricing" className="label-link">
                Pro plan
              </Link>
              .
            </p>
          )}
        </fieldset>

        <BrandVoiceSelector
          enabled={brandVoiceEnabled}
          onEnabledChange={setBrandVoiceEnabled}
          selectedProfile={selectedBrandProfile}
          onProfileChange={setSelectedBrandProfile}
        />

        {error && (
          <div role="alert" className="border-t-2 border-mark bg-destructive-muted px-4 py-3">
            <p className="font-bold">
              {errorKind === 'limit'
                ? 'Usage Limit Reached'
                : errorKind === 'rate-limit'
                  ? 'Rate Limit'
                  : errorKind === 'auth'
                    ? 'Authentication Required'
                    : errorKind === 'forbidden'
                      ? 'Upgrade Required'
                      : errorKind === 'unavailable'
                        ? 'Service Unavailable'
                        : errorKind === 'offline'
                          ? 'Connection Error'
                          : 'Error'}
            </p>
            <p>{error}</p>
            {errorKind === 'auth' && (
              <Link href="/sign-in" className="label-link mt-1">
                Sign in
              </Link>
            )}
            {(errorKind === 'forbidden' || errorKind === 'limit') && (
              <Link href="/pricing" className="label-link mt-1">
                Upgrade your plan
              </Link>
            )}
            {(errorKind === 'unavailable' || errorKind === 'offline') && (
              <button type="submit" className="label-link mt-1">
                Retry
              </button>
            )}
            {errorKind === 'rate-limit' && retryAfterSeconds && (
              <p>Try again in {retryAfterSeconds}s</p>
            )}
            {errorKind === 'generic' && (
              <button type="button" onClick={() => setError(null)} className="label-link mt-1">
                Dismiss
              </button>
            )}
          </div>
        )}

        <button
          type="submit"
          className="cta-primary h-14 w-full rounded-xs text-lg"
        >
          Generate Blog Post
        </button>
      </form>
    </div>
  );
}

export default function ContentGenerator(props: ContentGeneratorProps) {
  return useContentGeneratorView(props)
}
