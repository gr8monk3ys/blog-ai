import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import ConfirmModal, { type ConfirmModalVariant } from '../../../components/ui/ConfirmModal'

function open(variant: ConfirmModalVariant) {
  const onConfirm = vi.fn()
  const onClose = vi.fn()
  render(
    <ConfirmModal
      isOpen
      onClose={onClose}
      onConfirm={onConfirm}
      title="Delete this draft?"
      message="It can’t be brought back."
      confirmLabel="Delete"
      variant={variant}
    />
  )
  return { onConfirm, onClose }
}

describe('ConfirmModal', () => {
  // Cancel had the focus ring, but Enter anywhere in the dialog confirmed, so
  // pressing the focused Cancel button deleted the thing.
  it('Enter on a destructive dialog presses the focused Cancel, not Delete', async () => {
    const { onConfirm, onClose } = open('danger')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus())
    await userEvent.keyboard('{Enter}')
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Enter confirms when nothing is lost, because the confirm button has focus', async () => {
    const { onConfirm } = open('info')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus())
    await userEvent.keyboard('{Enter}')
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})
