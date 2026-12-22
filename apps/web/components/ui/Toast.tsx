'use client'

import { useEffect } from 'react'
import {
  CheckCircleIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'

export type ToastVariant = 'success' | 'error' | 'warning' | 'info'

export interface ToastProps {
  isVisible: boolean
  message: string
  variant?: ToastVariant
  duration?: number
  onClose: () => void
}

// A slip of white sheet with a black edge; only the icon carries the signal
// colour (DESIGN.md → Colors → Signal). No shadow, no tinted fill.
const variantConfig: Record<ToastVariant, { icon: React.ElementType; iconColor: string }> = {
  success: { icon: CheckCircleIcon, iconColor: 'text-success' },
  error: { icon: ExclamationCircleIcon, iconColor: 'text-destructive' },
  warning: { icon: ExclamationTriangleIcon, iconColor: 'text-warning' },
  info: { icon: InformationCircleIcon, iconColor: 'text-info' },
}

export default function Toast({
  isVisible,
  message,
  variant = 'info',
  duration = 3000,
  onClose,
}: ToastProps) {
  const config = variantConfig[variant]
  const Icon = config.icon

  useEffect(() => {
    if (isVisible && duration > 0) {
      const timer = setTimeout(() => {
        onClose()
      }, duration)
      return () => clearTimeout(timer)
    }
  }, [isVisible, duration, onClose])

  return (
    <>
      {isVisible && (
        <div
          className="fixed inset-x-4 top-20 z-50 flex items-center gap-3 rounded-xs border border-foreground bg-card py-2 pr-2 pl-4 text-card-foreground sm:left-auto sm:max-w-md"
          role="alert"
          aria-live="polite"
        >
          <Icon
            aria-hidden="true"
            className={`w-5 h-5 shrink-0 ${config.iconColor}`}
          />
          <span className="flex-1 font-medium">
            {message}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 items-center justify-center rounded-xs hover:bg-accent"
            aria-label="Dismiss notification"
          >
            <XMarkIcon className="size-5" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  )
}
