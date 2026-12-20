import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

import { FormatSelector } from '../../components/remix/FormatSelector'
import { ResultsPanel } from '../../components/remix/ResultsPanel'

/**
 * The remix format cards and the empty results panel showed placeholder words
 * where emoji used to be, at icon size: "(bird) Twitter Thread",
 * "(briefcase) LinkedIn Post", "(refresh)". On a 390px phone the extra width
 * pushed the right column of cards 19px past the screen.
 */
const formats = [
  { format: 'linkedin_post', name: 'LinkedIn Post', platform: 'linkedin' },
  { format: 'twitter_thread', name: 'Twitter Thread', platform: 'twitter' },
]

describe('remix screens', () => {
  it('show format cards without placeholder icon words', () => {
    const { container } = render(
      <FormatSelector
        formats={formats as never}
        selectedFormats={[]}
        previews={new Map()}
        isTransforming={false}
        onToggleFormat={vi.fn()}
        onTransform={vi.fn()}
      />
    )
    expect(screen.getByText('LinkedIn Post')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/\((bird|briefcase|doc)\)/)
  })

  it('show an empty results panel without a placeholder icon word', () => {
    const { container } = render(
      <ResultsPanel
        results={[]}
        formats={formats as never}
        selectedResult={null}
        onSelectResult={vi.fn()}
      />
    )
    expect(screen.getByText('No Remixed Content Yet')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/\(refresh\)/)
  })
})
