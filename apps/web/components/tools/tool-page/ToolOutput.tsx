'use client'
import Link from 'next/link'
import ExportMenu from '../../ExportMenu'
import FavoriteButton from '../../history/FavoriteButton'
import { Working } from '../../ui/Working'
import ContentScore from '../ContentScore'
import VariationCompare from '../VariationCompare'
import PlagiarismCheck from '../PlagiarismCheck'
import type { ExportContent, ExportFormat } from '../../ExportMenu'
import type { ContentScoreResult } from '../ContentScore'
import type { ContentVariation } from '../VariationCompare'
import type { Tool } from '../../../types/tools'
import type { PlagiarismCheckResult } from '../../../types/plagiarism'

interface ToolOutputProps {
  tool: Tool
  inputText: string
  output: string | null
  variations: ContentVariation[]
  selectedVariation: ContentVariation | null
  onVariationSelect: (variation: ContentVariation) => void
  contentScore: ContentScoreResult | null
  scoringLoading: boolean
  plagiarismResult: PlagiarismCheckResult | null
  plagiarismLoading: boolean
  plagiarismError: string | null
  onPlagiarismCheck: (opts?: { skipCache?: boolean }) => void
  savedContentId: string | null
  isFavorite: boolean
  onFavoriteToggle: (newStatus: boolean) => void
  copied: boolean
  onCopy: () => void
  onExportComplete: (format: ExportFormat, success: boolean) => void
  onSaveTemplateClick: () => void
  loading: boolean
}

/**
 * Get export content from tool output
 */
function getExportContent(
  tool: Tool,
  inputText: string,
  output: string
): ExportContent {
  return {
    title: `${tool.name} - ${inputText.substring(0, 50)}${inputText.length > 50 ? '...' : ''}`,
    content: output,
    type: 'tool',
    metadata: {
      date: new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      toolName: tool.name,
      description: tool.description,
    },
  }
}

/** The draft, on the sheet beside the form, with its checks under it. */
export default function ToolOutput({
  tool,
  inputText,
  output,
  variations,
  selectedVariation,
  onVariationSelect,
  contentScore,
  scoringLoading,
  plagiarismResult,
  plagiarismLoading,
  plagiarismError,
  onPlagiarismCheck,
  savedContentId,
  isFavorite,
  onFavoriteToggle,
  copied,
  onCopy,
  onExportComplete,
  onSaveTemplateClick,
  loading,
}: ToolOutputProps) {
  return (
    <div className="min-w-0 space-y-6">
      {/* Always mounted, so screen readers hear when generated text arrives. */}
      <p className="sr-only" role="status">
        {copied ? 'Copied to clipboard' : output && !loading ? 'Your draft is ready.' : ''}
      </p>

      {loading ? (
        <Working label="Writing your draft…" />
      ) : (
        <>
          {variations.length > 0 && (
            <VariationCompare
              variations={variations}
              isLoading={loading}
              onSelect={onVariationSelect}
              selectedId={selectedVariation?.id}
            />
          )}

          {output ? (
            <>
              <section aria-labelledby="draft-heading" className="sheet crop-marks">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3 sm:px-8">
                  <h2 id="draft-heading" className="flex items-center gap-2 font-bold">
                    {selectedVariation ? `Version ${selectedVariation.label}` : 'Your draft'}
                    {savedContentId && (
                      <FavoriteButton
                        contentId={savedContentId}
                        isFavorite={isFavorite}
                        onToggle={onFavoriteToggle}
                        size="sm"
                      />
                    )}
                  </h2>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={onCopy} className="cta-secondary h-10 rounded-xs px-4">
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                    <ExportMenu
                      content={getExportContent(tool, inputText, output)}
                      onExportComplete={onExportComplete}
                    />
                  </div>
                </div>
                <p className="max-w-[68ch] px-5 py-6 text-[1.0625rem] leading-relaxed whitespace-pre-wrap sm:px-8 sm:py-8">
                  {output}
                </p>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-border px-5 py-3 sm:px-8">
                  <button type="button" onClick={onSaveTemplateClick} className="label-link">
                    Save this form as a template
                  </button>
                  {savedContentId && (
                    <Link href="/history" className="label-link">
                      Saved in your history
                    </Link>
                  )}
                </div>
              </section>

              {(contentScore || scoringLoading) && (
                <ContentScore scores={contentScore!} isLoading={scoringLoading} showDetails={true} />
              )}

              <PlagiarismCheck
                result={plagiarismResult}
                loading={plagiarismLoading}
                error={plagiarismError}
                onRun={onPlagiarismCheck}
              />
            </>
          ) : variations.length === 0 ? (
            <div className="crop-marks hidden min-h-96 border-2 border-dashed border-foreground/25 p-8 lg:block">
              <p className="max-w-[24ch] text-section-title">Your draft lands here.</p>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
