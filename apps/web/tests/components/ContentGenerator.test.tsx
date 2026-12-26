import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ContentGenerator from '../../components/ContentGenerator'
import * as api from '../../lib/api'

const { mockCheckServerConnection, mockGenerateBlogPost, mockCheckUsage } = vi.hoisted(() => ({
  mockCheckServerConnection: vi.fn(),
  mockGenerateBlogPost: vi.fn(),
  mockCheckUsage: vi.fn(),
}))

const { mockSaveGeneration } = vi.hoisted(() => ({ mockSaveGeneration: vi.fn() }))

vi.mock('../../lib/history-api', () => ({
  historyApi: { saveGeneration: mockSaveGeneration },
}))

const { mockUseLlmConfig } = vi.hoisted(() => ({
  mockUseLlmConfig: vi.fn(() => ({
    availableProviders: ['openai', 'anthropic', 'gemini'],
    defaultProvider: 'openai',
  })),
}))

// Mock the api module
vi.mock('../../lib/api', () => {
  class ApiError extends Error {
    status: number
    data: unknown

    constructor(message: string, status: number, data: unknown) {
      super(message)
      this.name = 'ApiError'
      this.status = status
      this.data = data
    }
  }

  return {
    ApiError,
    getDefaultHeaders: vi.fn(() => ({ 'Content-Type': 'application/json' })),
    checkServerConnection: mockCheckServerConnection,
  }
})

vi.mock('../../lib/blog-stream', () => ({ generateBlogPost: mockGenerateBlogPost }))

vi.mock('../../components/UsageIndicator', () => ({
  useUsageCheck: () => ({
    canGenerate: true,
    remaining: null,
    loading: false,
    checkUsage: mockCheckUsage,
  }),
}))

const { mockPlanAccess } = vi.hoisted(() => ({
  mockPlanAccess: vi.fn((): 'checking' | 'included' | 'locked' => 'included'),
}))

vi.mock('../../hooks/usePlanFeature', () => ({
  usePlanFeature: () => mockPlanAccess(),
}))

vi.mock('../../hooks/useLlmConfig', () => ({
  useLlmConfig: () => mockUseLlmConfig(),
}))

vi.mock('../../components/brand/BrandVoiceSelector', () => ({
  default: ({
    onEnabledChange,
    onProfileChange,
  }: {
    onEnabledChange: (enabled: boolean) => void
    onProfileChange: (profile: { id: string } | null) => void
  }) => (
    <div data-testid="brand-voice-selector">
      <button type="button" onClick={() => onEnabledChange(true)}>
        Enable Brand Voice
      </button>
      <button type="button" onClick={() => onEnabledChange(false)}>
        Disable Brand Voice
      </button>
      <button type="button" onClick={() => onProfileChange({ id: 'brand-1' })}>
        Pick Brand Profile
      </button>
      <button type="button" onClick={() => onProfileChange(null)}>
        Clear Brand Profile
      </button>
    </div>
  ),
}))

describe('ContentGenerator', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  const mockSetContent = vi.fn()
  const mockSetLoading = vi.fn()
  const defaultProps = {
    conversationId: 'test-conversation-123',
    setContent: mockSetContent,
    setLoading: mockSetLoading,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockUseLlmConfig.mockReturnValue({
      availableProviders: ['openai', 'anthropic', 'gemini'],
      defaultProvider: 'openai',
    })
    mockSaveGeneration.mockResolvedValue({ id: 'saved-1' })
    mockPlanAccess.mockReturnValue('included')
    mockCheckUsage.mockResolvedValue({ allowed: true, message: null })
    mockCheckServerConnection.mockResolvedValue(true)
    mockGenerateBlogPost.mockResolvedValue({
      success: true,
      type: 'blog',
      content: {
        title: 'Generated Blog',
        sections: [],
        description: '',
        date: '',
        image: '',
        tags: [],
      },
    })
    vi.mocked(global.fetch).mockReset()
  })

  describe('Rendering', () => {
    it('should render the form with all fields', () => {
      render(<ContentGenerator {...defaultProps} />)

      expect(screen.getByText('Blog Post Generator')).toBeInTheDocument()
      expect(screen.getByLabelText(/what would you like to write about/i)).toBeInTheDocument()
      expect(screen.getByLabelText(/keywords/i)).toBeInTheDocument()
      expect(screen.getByLabelText(/tone/i)).toBeInTheDocument()
    })

    it('should render advanced options switches', () => {
      vi.stubEnv('NEXT_PUBLIC_FEATURE_WEB_RESEARCH', 'true')
      render(<ContentGenerator {...defaultProps} />)

      expect(screen.getByText('Use web research')).toBeInTheDocument()
      expect(screen.getByText('Proofread content')).toBeInTheDocument()
      expect(screen.getByText('Humanize content')).toBeInTheDocument()
    })

    it('hides web research when this deployment has no research keys', () => {
      // Without SERP/Tavily keys the API raises ResearchError and the draft fails.
      vi.stubEnv('NEXT_PUBLIC_FEATURE_WEB_RESEARCH', '')
      render(<ContentGenerator {...defaultProps} />)

      expect(screen.queryByText('Use web research')).toBeNull()
      expect(screen.queryByLabelText(/enable web research/i)).toBeNull()
      expect(screen.getByText('Proofread content')).toBeInTheDocument()
    })

    it('should render submit button', () => {
      render(<ContentGenerator {...defaultProps} />)

      expect(screen.getByRole('button', { name: /generate blog post/i })).toBeInTheDocument()
    })
  })

  describe('Form Inputs', () => {
    it('should update topic when typed', async () => {
      const user = userEvent.setup()
      render(<ContentGenerator {...defaultProps} />)

      const topicInput = screen.getByLabelText(/what would you like to write about/i)
      await user.type(topicInput, 'AI in Healthcare')

      expect(topicInput).toHaveValue('AI in Healthcare')
    })

    it('should update keywords when typed', async () => {
      const user = userEvent.setup()
      render(<ContentGenerator {...defaultProps} />)

      const keywordsInput = screen.getByLabelText(/keywords/i)
      await user.type(keywordsInput, 'AI, healthcare, technology')

      expect(keywordsInput).toHaveValue('AI, healthcare, technology')
    })

    it('should change tone selection', async () => {
      const user = userEvent.setup()
      render(<ContentGenerator {...defaultProps} />)

      const toneSelect = screen.getByLabelText(/tone/i)
      await user.selectOptions(toneSelect, 'conversational')

      expect(toneSelect).toHaveValue('conversational')
    })

    it('should have all tone options', () => {
      render(<ContentGenerator {...defaultProps} />)

      const toneSelect = screen.getByLabelText(/tone/i)
      const options = Array.from(toneSelect.querySelectorAll('option'))

      expect(options.map((o) => o.value)).toEqual([
        'informative',
        'conversational',
        'professional',
        'friendly',
        'authoritative',
        'technical',
      ])
    })

    it('should disable provider selector when only one provider is available', () => {
      mockUseLlmConfig.mockReturnValue({
        availableProviders: ['openai'],
        defaultProvider: 'openai',
      })

      render(<ContentGenerator {...defaultProps} />)

      expect(screen.getByLabelText(/model provider/i)).toBeDisabled()
    })
  })

  describe('Form Submission', () => {
    it('should require topic field', () => {
      render(<ContentGenerator {...defaultProps} />)

      const topicInput = screen.getByLabelText(/what would you like to write about/i)
      expect(topicInput).toBeRequired()
    })

    it('should call setLoading(true) on submit', async () => {
      const user = userEvent.setup()
      vi.mocked(api.checkServerConnection).mockResolvedValue(false)

      render(<ContentGenerator {...defaultProps} />)

      await user.type(
        screen.getByLabelText(/what would you like to write about/i),
        'Test Topic'
      )
      await user.click(screen.getByRole('button', { name: /generate blog post/i }))

      expect(mockSetLoading).toHaveBeenCalledWith(true)
    })

    it('should use mock data when server is not connected', async () => {
      vi.useFakeTimers()
      vi.mocked(api.checkServerConnection).mockResolvedValue(false)

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Test Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      // Advance timers to trigger mock data
      await vi.advanceTimersByTimeAsync(3500)

      expect(mockSetContent).toHaveBeenCalled()
      const contentArg = mockSetContent.mock.calls[0]?.[0]
      expect(contentArg).toBeDefined()
      expect(contentArg!.success).toBe(true)
      expect(contentArg!.type).toBe('blog')

      vi.useRealTimers()
    })

    it('should make API call when server is connected', async () => {
      vi.mocked(api.checkServerConnection).mockResolvedValue(true)
      mockGenerateBlogPost.mockResolvedValueOnce({
        success: true,
        type: 'blog',
        content: {
          title: 'Generated Blog',
          sections: [],
          description: '',
          date: '',
          image: '',
          tags: [],
        },
      })

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Test Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(mockGenerateBlogPost).toHaveBeenCalledWith(
          expect.objectContaining({ topic: 'Test Topic' }),
          expect.any(Function)
        )
      })
    })

    it('should send correct request body', async () => {
      vi.mocked(api.checkServerConnection).mockResolvedValue(true)
      mockGenerateBlogPost.mockResolvedValueOnce({
        success: true,
        type: 'blog',
        content: {
          title: 'Test',
          sections: [],
          description: '',
          date: '',
          image: '',
          tags: [],
        },
      })

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'My Topic' } }
      )
      fireEvent.change(screen.getByLabelText(/keywords/i), {
        target: { value: 'key1, key2' },
      })
      fireEvent.change(screen.getByLabelText(/tone/i), {
        target: { value: 'professional' },
      })
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        const body = mockGenerateBlogPost.mock.calls[0]?.[0]

        expect(body.topic).toBe('My Topic')
        expect(body.keywords).toEqual(['key1', 'key2'])
        expect(body.tone).toBe('professional')
        expect(body.conversation_id).toBe('test-conversation-123')
      })
    })

    it('saves a finished post to History, so leaving the page does not lose it', async () => {
      const content = {
        title: 'Bread at home',
        description: 'Bake it.',
        date: '',
        image: '',
        tags: [],
        sections: [{ title: 'Introduction', subtopics: [{ title: '', content: 'One.\n\nTwo.' }] }],
      }
      mockGenerateBlogPost.mockResolvedValue({ success: true, type: 'blog', content })
      const user = userEvent.setup()
      render(<ContentGenerator {...defaultProps} />)
      await user.type(screen.getByLabelText(/what would you like to write about/i), 'Bread')
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => expect(mockSaveGeneration).toHaveBeenCalledTimes(1))
      expect(mockSaveGeneration).toHaveBeenCalledWith(
        expect.objectContaining({
          tool_id: 'blog-post-generator',
          title: 'Bread at home',
          inputs: expect.objectContaining({ topic: 'Bread', tone: 'informative' }),
          output: 'Bread at home\n\nBake it.\n\n## Introduction\n\nOne.\n\nTwo.',
          provider: 'openai',
        })
      )
    })

    it('still shows the post when saving it to History fails', async () => {
      mockSaveGeneration.mockRejectedValue(new Error('down'))
      const user = userEvent.setup()
      render(<ContentGenerator {...defaultProps} />)
      await user.type(screen.getByLabelText(/what would you like to write about/i), 'Bread')
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => expect(mockSaveGeneration).toHaveBeenCalled())
      expect(mockSetContent).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('does not start a second post, and a second bill, while one is being written', async () => {
      render(<ContentGenerator {...defaultProps} loading />)
      const button = screen.getByRole('button', { name: 'Writing…' })
      expect(button).toHaveAttribute('aria-disabled', 'true')

      fireEvent.submit(button)

      await Promise.resolve()
      expect(mockCheckUsage).not.toHaveBeenCalled()
      expect(mockSetLoading).not.toHaveBeenCalled()
    })

    it('shows the API\'s own limit message when the quota check refuses', async () => {
      // The API says which limit was hit and when it resets; a generic line
      // dropped both ("monthly, resets <date>").
      mockCheckUsage.mockResolvedValue({
        allowed: false,
        message: 'Monthly quota of 5 generations exceeded. Resets on 2027-01-01.',
      })

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Limited Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      expect(
        await screen.findByText('Monthly quota of 5 generations exceeded. Resets on 2027-01-01.')
      ).toBeInTheDocument()
      expect(mockGenerateBlogPost).not.toHaveBeenCalled()
    })

    it('should prevent submission when usage limit is reached', async () => {
      mockCheckUsage.mockResolvedValue({ allowed: false, message: null })

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Limited Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(screen.getByText('Usage Limit Reached')).toBeInTheDocument()
      })
      expect(mockGenerateBlogPost).not.toHaveBeenCalled()
    })

    it('should require a brand profile when brand voice is enabled', async () => {
      render(<ContentGenerator {...defaultProps} />)

      fireEvent.click(screen.getByRole('button', { name: /enable brand voice/i }))
      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Brand Voice Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(
          screen.getByText(/select a brand profile/i)
        ).toBeInTheDocument()
      })
      expect(mockGenerateBlogPost).not.toHaveBeenCalled()
    })

    it('should include brand_profile_id in request body when profile is selected', async () => {
      render(<ContentGenerator {...defaultProps} />)

      fireEvent.click(screen.getByRole('button', { name: /enable brand voice/i }))
      fireEvent.click(screen.getByRole('button', { name: /pick brand profile/i }))
      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Branded Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        const body = mockGenerateBlogPost.mock.calls[0]?.[0]
        expect(body.brand_profile_id).toBe('brand-1')
      })
    })
  })

  describe('Error Handling', () => {
    // The API answers 429 both for the per-minute rate limit and for a used-up
    // plan quota (error_code QUOTA_EXCEEDED). The quota case said "Please wait
    // a moment", which never helps; it must say the limit is reached and offer
    // the upgrade.
    it('shows the plan limit and an upgrade link when the quota is used up', async () => {
      vi.mocked(api.checkServerConnection).mockResolvedValue(true)
      mockGenerateBlogPost.mockRejectedValueOnce(
        new api.ApiError('Daily quota exceeded', 429, {
          success: false,
          error: 'Daily quota of 2 generations exceeded. Try again tomorrow or upgrade for higher limits.',
          error_code: 'QUOTA_EXCEEDED',
        })
      )

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Test Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(screen.getByText('Usage Limit Reached')).toBeInTheDocument()
      })
      expect(screen.getByText(/daily quota of 2 generations exceeded/i)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /upgrade your plan/i })).toHaveAttribute('href', '/pricing')
    })

    it('should display error on API failure', async () => {
      vi.mocked(api.checkServerConnection).mockResolvedValue(true)
      mockGenerateBlogPost.mockRejectedValueOnce(
        new Error('Content generation failed')
      )

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Test Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(screen.getByText('Error')).toBeInTheDocument()
        expect(screen.getByText('Content generation failed')).toBeInTheDocument()
      })
    })

    it('should display error on network failure', async () => {
      vi.mocked(api.checkServerConnection).mockResolvedValue(true)
      mockGenerateBlogPost.mockRejectedValueOnce(new Error('Network error'))

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Test Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(screen.getByText('Network error')).toBeInTheDocument()
      })
    })

    it('should allow dismissing error', async () => {
      vi.mocked(api.checkServerConnection).mockResolvedValue(true)
      mockGenerateBlogPost.mockRejectedValueOnce(new Error('Test error'))

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Test Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(screen.getByText('Test error')).toBeInTheDocument()
      })

      fireEvent.click(screen.getByRole('button', { name: /dismiss/i }))

      expect(screen.queryByText('Test error')).not.toBeInTheDocument()
    })

    it('should handle non-success response', async () => {
      vi.mocked(api.checkServerConnection).mockResolvedValue(true)
      mockGenerateBlogPost.mockResolvedValueOnce({
        success: false,
        detail: 'Validation failed',
      })

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Test Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(screen.getByText('Validation failed')).toBeInTheDocument()
      })
    })

    it('should show auth message for 401 errors', async () => {
      const ApiErrorClass = (api as unknown as { ApiError: typeof Error }).ApiError
      mockGenerateBlogPost.mockRejectedValueOnce(
        new (ApiErrorClass as unknown as new (
          message: string,
          status: number,
          data: unknown
        ) => Error)('Unauthorized', 401, {})
      )

      render(<ContentGenerator {...defaultProps} />)
      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Auth Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(screen.getByText('Authentication Required')).toBeInTheDocument()
      })
      expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute(
        'href',
        '/sign-in'
      )
    })

    it('should show upgrade message for 403 errors', async () => {
      const ApiErrorClass = (api as unknown as { ApiError: typeof Error }).ApiError
      mockGenerateBlogPost.mockRejectedValueOnce(
        new (ApiErrorClass as unknown as new (
          message: string,
          status: number,
          data: unknown
        ) => Error)('Forbidden', 403, {})
      )

      render(<ContentGenerator {...defaultProps} />)
      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Forbidden Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(screen.getByText('Upgrade Required')).toBeInTheDocument()
      })
      expect(
        screen.getByRole('link', { name: /upgrade your plan/i })
      ).toHaveAttribute('href', '/pricing')
    })

    it('should show retry-after messaging for 429 errors', async () => {
      const ApiErrorClass = (api as unknown as { ApiError: typeof Error }).ApiError
      mockGenerateBlogPost.mockRejectedValueOnce(
        new (ApiErrorClass as unknown as new (
          message: string,
          status: number,
          data: unknown
        ) => Error)('Rate limited', 429, { retry_after: 7 })
      )

      render(<ContentGenerator {...defaultProps} />)
      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Rate Limited Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(screen.getByText('Rate Limit')).toBeInTheDocument()
        expect(screen.getByText(/try again in 7s/i)).toBeInTheDocument()
      })
    })

    it('should show unavailable message for 503 errors', async () => {
      const ApiErrorClass = (api as unknown as { ApiError: typeof Error }).ApiError
      mockGenerateBlogPost.mockRejectedValueOnce(
        new (ApiErrorClass as unknown as new (
          message: string,
          status: number,
          data: unknown
        ) => Error)('Unavailable', 503, {})
      )

      render(<ContentGenerator {...defaultProps} />)
      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Unavailable Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(screen.getByText('Service Unavailable')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
      })
    })

    it('should show offline message for fetch TypeError', async () => {
      mockGenerateBlogPost.mockRejectedValueOnce(
        new TypeError('fetch failed')
      )

      render(<ContentGenerator {...defaultProps} />)
      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Offline Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(screen.getByText('Connection Error')).toBeInTheDocument()
      })
    })
  })

  describe('Loading State', () => {
    it('should call setLoading(false) after successful response', async () => {
      vi.mocked(api.checkServerConnection).mockResolvedValue(true)
      mockGenerateBlogPost.mockResolvedValueOnce({
        success: true,
        type: 'blog',
        content: {
          title: 'Test',
          sections: [],
          description: '',
          date: '',
          image: '',
          tags: [],
        },
      })

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Test Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(mockSetLoading).toHaveBeenLastCalledWith(false)
      })
    })

    it('should call setLoading(false) after error', async () => {
      vi.mocked(api.checkServerConnection).mockResolvedValue(true)
      mockGenerateBlogPost.mockRejectedValueOnce(new Error('Failed'))

      render(<ContentGenerator {...defaultProps} />)

      fireEvent.change(
        screen.getByLabelText(/what would you like to write about/i),
        { target: { value: 'Test Topic' } }
      )
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() => {
        expect(mockSetLoading).toHaveBeenLastCalledWith(false)
      })
    })
  })

  describe('Option Toggles', () => {
    it('should toggle advanced option switches', async () => {
      vi.stubEnv('NEXT_PUBLIC_FEATURE_WEB_RESEARCH', 'true')
      const user = userEvent.setup()
      render(<ContentGenerator {...defaultProps} />)

      const researchToggle = screen.getByLabelText(/enable web research/i)
      const proofreadToggle = screen.getByLabelText(/enable proofreading/i)
      const humanizeToggle = screen.getByLabelText(/enable content humanization/i)

      expect(researchToggle).toHaveAttribute('aria-checked', 'false')
      expect(proofreadToggle).toHaveAttribute('aria-checked', 'true')
      expect(humanizeToggle).toHaveAttribute('aria-checked', 'true')

      await user.click(researchToggle)
      await user.click(proofreadToggle)
      await user.click(humanizeToggle)

      expect(researchToggle).toHaveAttribute('aria-checked', 'true')
      expect(proofreadToggle).toHaveAttribute('aria-checked', 'false')
      expect(humanizeToggle).toHaveAttribute('aria-checked', 'false')
    })

    // The API refuses seo_optimize and fact_check below Pro (require_pro_tier in
    // routes/blog.py). Free users saw both switches with nothing saying so, and
    // turning one on ended in "This feature requires a Pro plan".
    it('marks SEO optimize and Fact check as Pro and keeps them off for a plan without Pro', () => {
      mockPlanAccess.mockReturnValue('locked')
      render(<ContentGenerator {...defaultProps} />)

      for (const name of [/enable seo optimization/i, /enable fact checking/i]) {
        const toggle = screen.getByLabelText(name)
        expect(toggle).toBeDisabled()
        expect(toggle).toHaveAttribute('aria-checked', 'false')
      }
      expect(screen.getAllByText('Pro')).toHaveLength(2)
      expect(screen.getByRole('link', { name: /pro plan/i })).toHaveAttribute('href', '/pricing')
    })

    it('leaves SEO optimize and Fact check usable on Pro', () => {
      mockPlanAccess.mockReturnValue('included')
      render(<ContentGenerator {...defaultProps} />)

      expect(screen.getByLabelText(/enable seo optimization/i)).toBeEnabled()
      expect(screen.getByLabelText(/enable fact checking/i)).toBeEnabled()
      expect(screen.queryByText('Pro')).toBeNull()
    })
  })

  describe('Passes the server can not run', () => {
    beforeEach(() => vi.stubEnv('NEXT_PUBLIC_FEATURE_WEB_RESEARCH', 'true'))

    const withFeatures = (features: Record<string, boolean>) =>
      mockUseLlmConfig.mockReturnValue({
        availableProviders: ['openai'],
        defaultProvider: 'openai',
        features: { image_generation: true, knowledge_base: false, ...features },
      })

    it('switches them off and says why', () => {
      withFeatures({ web_research: false, seo_optimization: false, fact_check: false })
      render(<ContentGenerator {...defaultProps} />)

      const research = screen.getByLabelText(/enable web research/i)
      expect(research).toBeDisabled()
      expect(research).toHaveAccessibleDescription('Web research isn’t set up on this server.')
      expect(screen.getByLabelText(/enable seo optimization/i)).toBeDisabled()
      expect(screen.getByLabelText(/enable fact checking/i)).toBeDisabled()
      expect(screen.getByLabelText(/enable proofreading/i)).toBeEnabled()
    })

    it('does not sell a Pro plan for a pass no plan can run here', () => {
      mockPlanAccess.mockReturnValue('locked')
      withFeatures({ seo_optimization: false, fact_check: false })
      const { rerender } = render(<ContentGenerator {...defaultProps} />)

      expect(screen.queryByText('Pro')).toBeNull()
      expect(screen.queryByRole('link', { name: /pro plan/i })).toBeNull()

      withFeatures({ seo_optimization: false, fact_check: true })
      rerender(<ContentGenerator {...defaultProps} />)
      expect(screen.getAllByText('Pro')).toHaveLength(1)
      expect(screen.getByText(/^Fact check comes with the/)).toBeInTheDocument()
    })

    it('leaves them on when the server can run them', () => {
      withFeatures({ web_research: true, seo_optimization: false, fact_check: true })
      render(<ContentGenerator {...defaultProps} />)

      expect(screen.getByLabelText(/enable web research/i)).toBeEnabled()
      expect(screen.getByLabelText(/enable fact checking/i)).toBeEnabled()
      expect(screen.getByLabelText(/enable seo optimization/i)).toBeDisabled()
    })

    it('leaves them on when an older server does not say', () => {
      withFeatures({})
      render(<ContentGenerator {...defaultProps} />)

      expect(screen.getByLabelText(/enable web research/i)).toBeEnabled()
    })

    it('does not ask for a pass that turned out to be unavailable', async () => {
      const { rerender } = render(<ContentGenerator {...defaultProps} />)
      fireEvent.click(screen.getByLabelText(/enable web research/i))
      withFeatures({ web_research: false })
      rerender(<ContentGenerator {...defaultProps} />)

      fireEvent.change(screen.getByLabelText(/what would you like to write about/i), {
        target: { value: 'Bread' },
      })
      fireEvent.submit(screen.getByRole('button', { name: /generate blog post/i }))

      await waitFor(() =>
        expect(mockGenerateBlogPost).toHaveBeenCalledWith(
          expect.objectContaining({ research: false }),
          expect.any(Function)
        )
      )
    })
  })
})
