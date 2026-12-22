'use client'

import { useState } from 'react'
import {
  BrandProfile,
  ToneKeyword,
  WritingStyle,
  Industry,
  WRITING_STYLES,
  TONE_KEYWORDS,
  INDUSTRIES,
} from '../../types/brand'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { cn } from '../../lib/cn'

interface BrandProfileFormProps {
  profile?: BrandProfile | null
  onSubmit: (data: BrandProfileFormData) => Promise<void>
  onCancel?: () => void
  isLoading?: boolean
}

export interface BrandProfileFormData {
  name: string
  toneKeywords: ToneKeyword[]
  writingStyle: WritingStyle
  exampleContent: string
  industry: Industry | null
  targetAudience: string
  preferredWords: string[]
  avoidWords: string[]
  brandValues: string[]
  contentThemes: string[]
}

const LABEL = 'mb-1 block font-semibold'
const FIELD = 'input-field w-full rounded-xs px-3 text-base'

/** A list of words, added one at a time with Enter or the button. */
function WordList({
  id,
  label,
  itemName,
  placeholder,
  words,
  onChange,
  struck = false,
}: {
  id: string
  label: string
  /** What one entry is, for the remove button: "preferred word". */
  itemName: string
  placeholder: string
  words: string[]
  onChange: (words: string[]) => void
  /** Words to leave out are struck through in red pencil. */
  struck?: boolean
}): React.ReactElement {
  const [draft, setDraft] = useState('')
  const add = (): void => {
    const word = draft.trim()
    if (!word) return
    if (!words.includes(word)) onChange([...words, word])
    setDraft('')
  }

  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          name={id}
          type="text"
          autoComplete="off"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            add()
          }}
          placeholder={placeholder}
          className={cn(FIELD, 'h-11 min-w-0 flex-1')}
        />
        <button
          type="button"
          onClick={add}
          aria-label={`Add ${itemName}`}
          className="cta-secondary h-11 rounded-xs px-4"
        >
          Add
        </button>
      </div>
      {words.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-4">
          {words.map((word) => (
            <li key={word} className="inline-flex items-center">
              {struck ? <del className="proof-del">{word}</del> : word}
              <button
                type="button"
                onClick={() => onChange(words.filter((w) => w !== word))}
                aria-label={`Remove ${itemName} ${word}`}
                className="inline-flex size-9 items-center justify-center text-muted-foreground hover:text-destructive"
              >
                <XMarkIcon aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function useBrandProfileFormView({
  profile,
  onSubmit,
  onCancel,
  isLoading = false,
}: BrandProfileFormProps) {
  const [name, setName] = useState(profile?.name || '')
  const [toneKeywords, setToneKeywords] = useState<ToneKeyword[]>(
    profile?.toneKeywords || []
  )
  const [writingStyle, setWritingStyle] = useState<WritingStyle>(
    profile?.writingStyle || 'balanced'
  )
  const [exampleContent, setExampleContent] = useState(
    profile?.exampleContent || ''
  )
  const [industry, setIndustry] = useState<Industry | null>(
    profile?.industry || null
  )
  const [targetAudience, setTargetAudience] = useState(
    profile?.targetAudience || ''
  )
  const [preferredWords, setPreferredWords] = useState<string[]>(
    profile?.preferredWords || []
  )
  const [avoidWords, setAvoidWords] = useState<string[]>(
    profile?.avoidWords || []
  )
  const [brandValues, setBrandValues] = useState<string[]>(
    profile?.brandValues || []
  )
  const [contentThemes, setContentThemes] = useState<string[]>(
    profile?.contentThemes || []
  )
  const [error, setError] = useState<string | null>(null)

  const handleToneToggle = (keyword: ToneKeyword) => {
    setToneKeywords((prev) =>
      prev.includes(keyword)
        ? prev.filter((k) => k !== keyword)
        : [...prev, keyword]
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!name.trim()) {
      setError('Profile name is required')
      return
    }

    if (toneKeywords.length === 0) {
      setError('Please select at least one tone keyword')
      return
    }

    try {
      await onSubmit({
        name: name.trim(),
        toneKeywords,
        writingStyle,
        exampleContent: exampleContent.trim(),
        industry,
        targetAudience: targetAudience.trim(),
        preferredWords,
        avoidWords,
        brandValues,
        contentThemes,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile')
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && (
        <p
          role="alert"
          className="mb-6 border-l-4 border-destructive bg-destructive-muted p-4 text-destructive"
        >
          {error}
        </p>
      )}

      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-2">
        <div className="space-y-6">
          <div>
            <label htmlFor="profile-name" className={LABEL}>
              Name
            </label>
            <input
              name="profile-name"
              autoComplete="off"
              type="text"
              id="profile-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Newsletter voice"
              className={cn(FIELD, 'h-11')}
              required
            />
          </div>

          <fieldset>
            <legend className={LABEL}>How it sounds</legend>
            <p className="mb-3 text-sm text-muted-foreground">
              Pick at least one. Three to five work best.
            </p>
            <div className="flex flex-wrap gap-2">
              {TONE_KEYWORDS.map((keyword) => {
                const selected = toneKeywords.includes(keyword.value)
                return (
                  <button
                    key={keyword.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleToneToggle(keyword.value)}
                    className={cn(
                      'min-h-11 rounded-xs border px-3 font-medium md:min-h-9',
                      selected
                        ? 'border-foreground bg-primary text-primary-foreground'
                        : 'border-input bg-card hover:border-foreground'
                    )}
                  >
                    {keyword.label}
                  </button>
                )
              })}
            </div>
          </fieldset>

          <div>
            <label htmlFor="writing-style" className={LABEL}>
              Writing style
            </label>
            <select
              name="writing-style"
              id="writing-style"
              value={writingStyle}
              onChange={(e) => setWritingStyle(e.target.value as WritingStyle)}
              className={cn(FIELD, 'h-11')}
            >
              {WRITING_STYLES.map((style) => (
                <option key={style.value} value={style.value}>
                  {style.label}: {style.description}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="example-content" className={LABEL}>
              A paragraph that sounds like you
            </label>
            <textarea
              name="example-content"
              autoComplete="off"
              id="example-content"
              value={exampleContent}
              onChange={(e) => setExampleContent(e.target.value)}
              placeholder="Paste something you’ve already published…"
              rows={7}
              className={cn(FIELD, 'py-2.5')}
            />
          </div>
        </div>

        <div className="space-y-6">
          <div>
            <label htmlFor="target-audience" className={LABEL}>
              Who it’s for
            </label>
            <textarea
              name="target-audience"
              autoComplete="off"
              id="target-audience"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              placeholder="Café owners who buy beans every week"
              rows={2}
              className={cn(FIELD, 'py-2.5')}
            />
          </div>

          <div>
            <label htmlFor="industry" className={LABEL}>
              Industry
            </label>
            <select
              name="industry"
              id="industry"
              value={industry || ''}
              onChange={(e) => setIndustry((e.target.value as Industry) || null)}
              className={cn(FIELD, 'h-11')}
            >
              <option value="">Choose one, or leave blank</option>
              {INDUSTRIES.map((ind) => (
                <option key={ind.value} value={ind.value}>
                  {ind.label}
                </option>
              ))}
            </select>
          </div>

          <WordList
            id="preferred-words-input"
            label="Words you like"
            itemName="preferred word"
            placeholder="plainspoken"
            words={preferredWords}
            onChange={setPreferredWords}
          />
          <WordList
            id="avoid-words-input"
            label="Words you’d never use"
            itemName="word to avoid"
            placeholder="leverage"
            words={avoidWords}
            onChange={setAvoidWords}
            struck
          />
          <WordList
            id="brand-values-input"
            label="What the brand stands for"
            itemName="brand value"
            placeholder="Fair prices"
            words={brandValues}
            onChange={setBrandValues}
          />
          <WordList
            id="content-themes-input"
            label="Topics you write about"
            itemName="content theme"
            placeholder="Home brewing"
            words={contentThemes}
            onChange={setContentThemes}
          />
        </div>
      </div>

      <div className="mt-8 flex flex-wrap gap-3 border-t border-border pt-6">
        <button type="submit" disabled={isLoading} className="cta-primary h-12 rounded-xs px-7 text-base">
          {isLoading ? 'Saving…' : profile ? 'Save changes' : 'Create voice'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="cta-secondary h-12 rounded-xs px-7 text-base">
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}

export default function BrandProfileForm(props: BrandProfileFormProps) {
  return useBrandProfileFormView(props)
}
