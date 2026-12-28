import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CitedText, PostSources } from '../../components/PostSources'
import { blogContentToPlainText } from '../../lib/blog-text'

const SOURCES = [
  { id: 1, title: 'A study', url: 'https://example.com/study' },
  { id: 2, title: 'Not a web page', url: 'javascript:alert(1)' },
]

describe('a post’s sources', () => {
  it('links each source, but only to a web address', () => {
    render(<PostSources sources={SOURCES} />)

    expect(screen.getByRole('link', { name: 'A study' })).toHaveAttribute('href', 'https://example.com/study')
    expect(screen.queryByRole('link', { name: 'Not a web page' })).not.toBeInTheDocument()
    expect(screen.getByText('Not a web page')).toBeInTheDocument()
  })

  it('links the markers in the text to the list, and leaves unknown ones alone', () => {
    const { container } = render(<CitedText text="Bread is old [1]. Very old [9]." sources={SOURCES} />)

    expect(container).toHaveTextContent('Bread is old [1]. Very old [9].')
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Source 1' })).toHaveAttribute('href', '#source-1')
  })

  it('go with the text that is exported and kept in History', () => {
    const text = blogContentToPlainText({
      title: 'Bread',
      description: 'Bake it.',
      date: '',
      image: '',
      tags: [],
      sections: [{ title: 'Introduction', subtopics: [{ title: '', content: 'Old [1].' }] }],
      sources: SOURCES.slice(0, 1),
    })

    expect(text).toBe(
      'Bread\n\nBake it.\n\n## Introduction\n\nOld [1].\n\n## Sources\n\n[1] A study: https://example.com/study'
    )
  })
})
