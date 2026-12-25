import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import OnboardingWizard from '../../components/onboarding/OnboardingWizard'

describe('OnboardingWizard', () => {
  it('ends at the generator every plan can use, with the chosen topic', () => {
    render(<OnboardingWizard />)
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    fireEvent.change(screen.getByLabelText('A topic to start with'), {
      target: { value: 'Bread & butter' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))

    // Not /bulk: batches are a Pro feature, and a new account is on Free.
    expect(screen.getByRole('link', { name: 'Write my first post' })).toHaveAttribute(
      'href',
      '/generate?topic=Bread+%26+butter'
    )
  })
})
