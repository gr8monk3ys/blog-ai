'use client'

import { Fragment, useRef } from 'react'
import { Dialog, Transition } from '@headlessui/react'

export type ConfirmModalVariant = 'danger' | 'warning' | 'info'

export interface ConfirmModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: ConfirmModalVariant
}

// The confirm button is the one filled button, except when it destroys
// something: then it is outlined in the error colour and Cancel has the focus.
const CONFIRM_BUTTON: Record<ConfirmModalVariant, string> = {
  danger: 'cta-secondary border-destructive text-destructive hover:text-destructive',
  warning: 'cta-primary',
  info: 'cta-primary',
}

export default function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'info',
}: ConfirmModalProps) {
  const confirmButtonRef = useRef<HTMLButtonElement>(null)
  const cancelButtonRef = useRef<HTMLButtonElement>(null)

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog
        as="div"
        className="relative z-50"
        onClose={onClose}
        initialFocus={variant === 'danger' ? cancelButtonRef : confirmButtonRef}
      >
        {/* Backdrop: a modal separates with the scrim, not a shadow or a blur. */}
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 overlay-scrim" aria-hidden="true" />
        </Transition.Child>

        {/* Modal container */}
        <div className="fixed inset-0 overflow-y-auto overscroll-contain">
          <div className="flex min-h-full items-center justify-center p-4 text-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-md rounded-xs border border-foreground bg-popover p-6 text-left text-popover-foreground transition">
                <Dialog.Title as="h2" className="text-card-title">
                  {title}
                </Dialog.Title>
                <Dialog.Description className="mt-2">{message}</Dialog.Description>

                {/* Actions */}
                <div className="mt-6 flex justify-end gap-3">
                  <button
                    ref={cancelButtonRef}
                    type="button"
                    onClick={onClose}
                    className="cta-secondary h-11 rounded-xs px-5"
                  >
                    {cancelLabel}
                  </button>
                  <button
                    ref={confirmButtonRef}
                    type="button"
                    onClick={onConfirm}
                    className={`h-11 rounded-xs px-5 ${CONFIRM_BUTTON[variant]}`}
                  >
                    {confirmLabel}
                  </button>
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}
