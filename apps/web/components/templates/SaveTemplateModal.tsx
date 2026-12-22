'use client'

import { Fragment, useState } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { XMarkIcon, BookmarkIcon } from '@heroicons/react/24/outline'
import { TemplateCategory, TEMPLATE_CATEGORIES } from '../../types/templates'

interface SaveTemplateModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (data: SaveTemplateData) => Promise<void>
  toolId: string
  toolName: string
  presetInputs: Record<string, unknown>
}

interface SaveTemplateData {
  name: string
  description: string
  category: TemplateCategory
  tags: string[]
  isPublic: boolean
}

function useSaveTemplateModalView({
  isOpen,
  onClose,
  onSave,
  toolId: _toolId,
  toolName,
  presetInputs,
}: SaveTemplateModalProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<TemplateCategory>('content')
  const [tagsInput, setTagsInput] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!name.trim()) {
      setError('Template name is required')
      return
    }

    setSaving(true)
    try {
      const tags = tagsInput
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0)

      await onSave({
        name: name.trim(),
        description: description.trim(),
        category,
        tags,
        isPublic,
      })

      // Reset form and close
      setName('')
      setDescription('')
      setCategory('content')
      setTagsInput('')
      setIsPublic(true)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save template')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 overlay-scrim" />
        </Transition.Child>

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
              <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-xs bg-card p-6 text-left align-middle transition">
                <div className="flex items-center justify-between mb-4">
                  <Dialog.Title
                    as="h3"
                    className="text-lg font-semibold leading-6 text-foreground flex items-center gap-2"
                  >
                    <BookmarkIcon aria-hidden="true" className="w-5 h-5 text-foreground" />
                    Save as Template
                  </Dialog.Title>
                  <button
                    aria-label="Close"
                    type="button"
                    onClick={onClose}
                    className="text-muted-foreground hover:text-muted-foreground transition-colors"
                  >
                    <XMarkIcon aria-hidden="true" className="w-5 h-5" />
                  </button>
                </div>

                <p className="text-sm text-muted-foreground mb-4">
                  Save your current settings for “{toolName}“ as a reusable template.
                </p>

                {error && (
                  <div className="mb-4 p-3 rounded-xs bg-destructive-muted text-sm text-destructive border border-destructive/30" role="alert">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="template-name"
                      className="block mb-1 font-semibold"
                    >
                      Template Name *
                    </label>
                    <input
                      name="template-name"
                      autoComplete="name"
                      type="text"
                      id="template-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. SaaS Product Launch…"
                      className="input-field block w-full rounded-xs px-3 text-base h-11"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="template-description"
                      className="block mb-1 font-semibold"
                    >
                      Description
                    </label>
                    <textarea
                      name="template-description"
                      autoComplete="off"
                      id="template-description"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Describe what this template is for…"
                      rows={3}
                      className="input-field block w-full rounded-xs px-3 text-base py-2.5"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="template-category"
                      className="block mb-1 font-semibold"
                    >
                      Category
                    </label>
                    <select
                      name="template-category"
                      id="template-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as TemplateCategory)}
                      className="input-field block w-full rounded-xs px-3 text-base h-11"
                    >
                      {Object.entries(TEMPLATE_CATEGORIES).map(([key, info]) => (
                        <option key={key} value={key}>
                          {info.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="template-tags"
                      className="block mb-1 font-semibold"
                    >
                      Tags (comma-separated)
                    </label>
                    <input
                      name="template-tags"
                      autoComplete="off"
                      type="text"
                      id="template-tags"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder="e.g. landing-page, conversion, copy…"
                      className="input-field block w-full rounded-xs px-3 text-base h-11"
                    />
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      name="template-public"
                      type="checkbox"
                      id="template-public"
                      checked={isPublic}
                      onChange={(e) => setIsPublic(e.target.checked)}
                      className="h-4 w-4 rounded-xs border-border text-foreground"
                    />
                    <label
                      htmlFor="template-public"
                      className="text-sm text-foreground"
                    >
                      Make this template public
                    </label>
                  </div>

                  <div className="bg-muted rounded-xs p-3 border border-border">
                    <p className="text-sm text-muted-foreground mb-2">
                      Preset inputs to be saved:
                    </p>
                    <pre className="text-sm text-muted-foreground overflow-x-auto max-h-24">
                      {JSON.stringify(presetInputs, null, 2)}
                    </pre>
                  </div>

                  <div className="flex justify-end gap-3 pt-4">
                    <button
                      type="button"
                      onClick={onClose}
                      className="cta-secondary px-4 py-2 text-sm rounded-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving || !name.trim()}
                      className="cta-primary px-4 py-2 text-sm rounded-xs"
                    >
                      {saving ? 'Saving…' : 'Save Template'}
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

export default function SaveTemplateModal(props: SaveTemplateModalProps) {
  return useSaveTemplateModalView(props)
}
