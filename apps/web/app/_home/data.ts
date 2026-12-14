import type { ToolCategory } from '../../types/tools'

/**
 * The home page as a standards manual: every fact below is something the
 * pipeline or the API does today. No customers, no usage numbers, no claims
 * about output quality (PRODUCT.md → Evidence on Hand).
 */

export interface VoiceRule {
  do: string
  dont: string
}

/** 1.0 — the Do / Don't table under the headline. */
export const VOICE_RULES: VoiceRule[] = [
  { do: 'Your words, your sentence rhythm', dont: 'The same filler every AI writes' },
  { do: 'Your formality, measured from your writing', dont: 'One tone for every brand' },
  { do: 'A score before you publish', dont: 'Guessing whether it sounds like you' },
]

export interface Measure {
  ref: string
  name: string
  reads: string
}

/** 2.0 — what the analyzer actually measures in a writing sample. */
export const MEASURES: Measure[] = [
  { ref: '2.1', name: 'Tone', reads: 'How confident, warm, formal, playful or urgent the writing reads, as a distribution.' },
  { ref: '2.2', name: 'Vocabulary', reads: 'Average word length, vocabulary range, your recurring words and phrases.' },
  { ref: '2.3', name: 'Sentences', reads: 'Average sentence length, how often you ask questions, the transitions you use.' },
  { ref: '2.4', name: 'Style', reads: 'Formality, complexity and engagement, each scored from 0 to 1.' },
]

export interface Stage {
  name: string
  does: string
  plan?: 'Team'
  needsResearch?: boolean
}

/** 3.0 — the generation pipeline, in the order a post goes through it. */
export const STAGES: Stage[] = [
  {
    name: 'Research',
    does: 'Searches the web and keeps up to 8 cited sources for the draft to draw on.',
    needsResearch: true,
  },
  { name: 'Outline', does: 'Plans the post section by section around your topic and keywords.' },
  {
    name: 'Sections',
    does: 'Writes one section at a time, each with your brand voice summary in the prompt.',
  },
  { name: 'Proofread', does: 'Fixes grammar, spelling and clarity without changing what the post says.' },
  { name: 'Humanize', does: 'Rewrites the patterns that make a draft read as machine-written.' },
  {
    name: 'SEO loop',
    does: 'Scores the draft for search and rewrites until it clears the threshold.',
    plan: 'Team',
  },
  {
    name: 'Fact-check',
    does: 'Extracts each claim and checks it against sources, with a confidence score.',
    plan: 'Team',
    needsResearch: true,
  },
]

/** 4.0 — where a finished post can go. */
export const EXPORTS = ['Markdown', 'HTML', 'Plain text', 'PDF', 'WordPress blocks', 'Medium HTML']

/** The 12 formats `GET /api/v1/remix/formats` lists. */
export const REMIX_FORMATS = [
  'Twitter/X thread',
  'LinkedIn post',
  'Email newsletter',
  'YouTube script',
  'Instagram carousel',
  'Podcast show notes',
  'Facebook post',
  'TikTok script',
  'Medium article',
  'Press release',
  'Executive summary',
  'Slide deck outline',
]

export interface ToolCategoryLink {
  key: ToolCategory
  label: string
}

export const TOOL_CATEGORY_LINKS: ToolCategoryLink[] = [
  { key: 'blog', label: 'Blog & articles' },
  { key: 'seo', label: 'SEO & keywords' },
  { key: 'email', label: 'Email & outreach' },
  { key: 'social-media', label: 'Social media' },
  { key: 'business', label: 'Business & strategy' },
  { key: 'naming', label: 'Naming & branding' },
  { key: 'video', label: 'Video scripts' },
  { key: 'rewriting', label: 'Rewriting & editing' },
]
