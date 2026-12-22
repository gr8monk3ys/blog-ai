import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LogoMark, MARK_PATH } from '../../../components/brand/Logo'
import { Wordmark } from '../../../components/brand/Wordmark'
import { Button } from '../../../components/ui/Button'
import { Badge } from '../../../components/ui/Badge'
import { Card, CardTitle } from '../../../components/ui/Card'
import { Input } from '../../../components/ui/Input'
import { Select } from '../../../components/ui/Select'
import { Textarea } from '../../../components/ui/Textarea'

describe('brand', () => {
  it('the mark is decorative unless titled, and takes the red pencil from the theme', () => {
    const { container, rerender } = render(<LogoMark />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg.querySelector('path')).toHaveAttribute('d', MARK_PATH)
    expect(svg.querySelector('path')).toHaveAttribute('fill', 'hsl(var(--mark))')
    expect(svg.querySelector('path')).toHaveAttribute('fill-rule', 'evenodd')

    rerender(<LogoMark title="Blog AI" />)
    expect(screen.getByRole('img', { name: 'Blog AI' })).toBeInTheDocument()
  })

  it('the wordmark reads as "Blog AI" once, whatever the caret does to the letters', () => {
    const { container } = render(<Wordmark />)
    expect(screen.getByText('Blog AI')).toHaveClass('sr-only')
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('Blog AI')
    expect(container.querySelector('[data-caret]')).not.toBeNull()
  })
})

describe('Button', () => {
  it('defaults to the one primary button and type=button', () => {
    render(<Button>Save</Button>)
    const button = screen.getByRole('button', { name: 'Save' })
    expect(button).toHaveClass('cta-primary')
    expect(button).toHaveAttribute('type', 'button')
  })

  it('outline and secondary are the outlined button; link is the ink underline', () => {
    const { rerender } = render(<Button variant="outline">A</Button>)
    expect(screen.getByRole('button')).toHaveClass('cta-secondary')
    rerender(<Button variant="secondary">A</Button>)
    expect(screen.getByRole('button')).toHaveClass('cta-secondary')
    rerender(<Button variant="link">A</Button>)
    expect(screen.getByRole('button')).toHaveClass('ink-underline')
    rerender(<Button variant="destructive">A</Button>)
    expect(screen.getByRole('button')).toHaveClass('cta-secondary', 'text-destructive')
  })

  it('never stacks a ring; focus is the global outline', () => {
    render(<Button variant="ghost">A</Button>)
    expect(screen.getByRole('button').className).not.toMatch(/ring-/)
  })
})

describe('fields', () => {
  it('Input, Textarea and Select share the input-field treatment', () => {
    render(
      <>
        <Input aria-label="title" />
        <Textarea aria-label="body" />
        <Select aria-label="tone">
          <option>Plain</option>
        </Select>
      </>
    )
    expect(screen.getByLabelText('title')).toHaveClass('input-field')
    expect(screen.getByLabelText('body')).toHaveClass('input-field')
    expect(screen.getByLabelText('tone')).toHaveClass('input-field')
  })
})

describe('Card, Badge', () => {
  it('Card is a white sheet with a hairline and no shadow; its title is a heading', () => {
    render(
      <Card data-testid="card">
        <CardTitle>Draft</CardTitle>
      </Card>
    )
    const card = screen.getByTestId('card')
    expect(card).toHaveClass('bg-card', 'border-border')
    expect(card.className).not.toMatch(/shadow/)
    expect(screen.getByRole('heading', { name: 'Draft' })).toHaveClass('text-card-title')
  })

  it('Badge is a square tag; the filled form is black', () => {
    const { rerender } = render(<Badge variant="outline">Tag</Badge>)
    expect(screen.getByText('Tag')).toHaveClass('rounded-xs', 'bg-card')
    rerender(<Badge>PRO</Badge>)
    expect(screen.getByText('PRO')).toHaveClass('bg-primary')
    rerender(<Badge variant="success">Live</Badge>)
    expect(screen.getByText('Live')).toHaveClass('text-success')
  })
})
