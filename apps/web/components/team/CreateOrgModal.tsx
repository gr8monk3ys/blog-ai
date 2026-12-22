'use client'

import { Fragment, useState } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { apiFetch, API_ENDPOINTS } from '../../lib/api'

interface CreateOrgModalProps {
  open: boolean
  onClose: () => void
  onCreated: () => void
}

export default function CreateOrgModal({ open, onClose, onCreated }: CreateOrgModalProps) {
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return

    setLoading(true)
    setError(null)

    try {
      await apiFetch(API_ENDPOINTS.organizations.create, {
        method: 'POST',
        body: JSON.stringify({ name: name.trim() }),
      })
      setName('')
      onCreated()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create organization')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Transition appear show={open} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 overlay-scrim" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto overscroll-contain">
          <div className="flex min-h-full items-center justify-center p-4">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-xs bg-card p-6 transition">
                <Dialog.Title className="text-lg font-semibold text-foreground">
                  Create Organization
                </Dialog.Title>

                <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                  <div>
                    <label htmlFor="org-name" className="block font-semibold">
                      Organization Name
                    </label>
                    <input
                      name="org-name"
                      autoComplete="name"
                      id="org-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="input-field mt-1 block w-full rounded-xs px-3 text-base h-11"
                      placeholder="e.g. Marketing Team…"
                      required
                      maxLength={100}
                    />
                  </div>

                  {error && (
                    <p className="text-sm text-destructive" role="alert">{error}</p>
                  )}

                  <div className="flex justify-end gap-3">
                    <button
                      type="button"
                      onClick={onClose}
                      className="cta-secondary px-4 py-2 text-sm rounded-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={loading || !name.trim()}
                      className="cta-primary px-4 py-2 text-sm rounded-xs"
                    >
                      {loading ? 'Creating…' : 'Create'}
                    </button>
                  </div>
                </form>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}
