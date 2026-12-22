'use client'
import Toast from '../../ui/Toast'
import type { ToastState } from './types'

/** The tool page's copy and error messages, in the shared toast. */
export default function ToastNotification({
  toast,
  onClose,
}: {
  toast: ToastState
  onClose: () => void
}) {
  return (
    <Toast
      isVisible={toast.show}
      message={toast.message}
      variant={toast.type === 'success' ? 'success' : 'error'}
      duration={0}
      onClose={onClose}
    />
  )
}
