import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

vi.mock('../../../components/AppShell', () => ({
  default: ({ top, children }: { top: React.ReactNode; children: React.ReactNode }) => (
    <main>
      {top}
      {children}
    </main>
  ),
}))

import AccountPageClient from '../../../app/settings/account/AccountPageClient'

const fetchMock = vi.fn()

function typeConfirmation(word: string) {
  fireEvent.change(screen.getByLabelText(/type delete to confirm/i), { target: { value: word } })
}

describe('AccountPageClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  it('says what is deleted and what is kept', () => {
    render(<AccountPageClient />)

    expect(screen.getByRole('heading', { name: /delete your account/i })).toBeInTheDocument()
    expect(screen.getByText(/brand voices, templates, chats and knowledge files/i)).toBeInTheDocument()
    expect(screen.getByText(/subscription is cancelled straight away/i)).toBeInTheDocument()
    expect(screen.getByText(/record of past payments/i)).toBeInTheDocument()
  })

  it('only lets the button work once DELETE is typed', () => {
    render(<AccountPageClient />)
    const button = screen.getByRole('button', { name: /delete my account/i })

    expect(button).toBeDisabled()
    typeConfirmation('delete')
    expect(button).toBeDisabled()
    typeConfirmation('DELETE')
    expect(button).toBeEnabled()
  })

  it('shows that the account is gone after a delete', async () => {
    fetchMock.mockResolvedValue(new Response('{"deleted":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<AccountPageClient />)

    typeConfirmation('DELETE')
    fireEvent.click(screen.getByRole('button', { name: /delete my account/i }))

    expect(await screen.findByRole('heading', { name: /your account is deleted/i })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/account', { method: 'DELETE' })
  })

  it('shows the reason and keeps the form when the delete fails', async () => {
    fetchMock.mockResolvedValue(
      new Response('{"error":"Your account was not deleted, and nothing was removed."}', { status: 502 })
    )
    vi.stubGlobal('fetch', fetchMock)
    render(<AccountPageClient />)

    typeConfirmation('DELETE')
    fireEvent.click(screen.getByRole('button', { name: /delete my account/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/nothing was removed/i)
    expect(screen.getByRole('button', { name: /delete my account/i })).toBeEnabled()
  })
})
