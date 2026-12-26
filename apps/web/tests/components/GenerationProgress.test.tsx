import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GenerationProgress, SkippedStages } from '../../components/GenerationProgress'

describe('GenerationProgress', () => {
  it('announces the current stage and lists them all', () => {
    render(
      <GenerationProgress
        stages={[
          { stage: 'research', status: 'skipped', reason: 'Not set up.' },
          { stage: 'outline', status: 'done' },
          { stage: 'sections', status: 'started', current: 3, total: 7 },
          { stage: 'fact_check', status: 'waiting' },
        ]}
      />
    )

    expect(screen.getByRole('status')).toHaveTextContent('Writing section 3 of 7…')
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Web researchSkippedNot set up.',
      'OutlineDone',
      'Sections3 of 7',
      'Fact checkWaiting',
    ])
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Sections')
  })

  it('keeps the same live region from the first moment, so changes are read out', () => {
    const { rerender } = render(<GenerationProgress stages={[]} />)
    const region = screen.getByRole('status')
    expect(region).toHaveTextContent('Writing your blog post…')

    rerender(<GenerationProgress stages={[{ stage: 'outline', status: 'started' }]} />)

    expect(screen.getByRole('status')).toBe(region)
    expect(region).toHaveTextContent('Planning the outline…')
    expect(within(region).queryByRole('list')).not.toBeInTheDocument()
  })
})

describe('SkippedStages', () => {
  it('names what the draft went without and why', () => {
    render(<SkippedStages skipped={[{ stage: 'seo', reason: 'It didn’t work this time.' }]} />)

    expect(screen.getByRole('listitem')).toHaveTextContent('SEO pass. It didn’t work this time.')
  })

  it('shows nothing when every stage ran', () => {
    const { container } = render(<SkippedStages skipped={[]} />)

    expect(container).toBeEmptyDOMElement()
  })
})
