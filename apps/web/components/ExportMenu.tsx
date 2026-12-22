'use client'

import { useState, Fragment } from 'react'
import Link from 'next/link'
import { Menu, Transition } from '@headlessui/react'
import { getDefaultHeaders } from '../lib/api'
import { usePlanFeature } from '../hooks/usePlanFeature'

export type ExportFormat = 'markdown' | 'html' | 'text' | 'pdf' | 'clipboard' | 'wordpress' | 'medium'

export interface ExportContent {
  title: string
  content: string
  type: 'blog' | 'book' | 'tool'
  metadata?: {
    date?: string
    description?: string
    tags?: string[]
    toolName?: string
  }
}

interface ExportMenuProps {
  content: ExportContent
  onExportStart?: () => void
  onExportComplete?: (format: ExportFormat, success: boolean) => void
  className?: string
  disabled?: boolean
}

interface ExportOption {
  id: ExportFormat
  name: string
  description: string
  extension?: string
}

const exportOptions: ExportOption[] = [
  {
    id: 'clipboard',
    name: 'Copy to Clipboard',
    description: 'Copy content as plain text',
  },
  {
    id: 'markdown',
    name: 'Markdown',
    description: 'Download as .md file',
    extension: '.md',
  },
  {
    id: 'html',
    name: 'HTML',
    description: 'Download styled HTML',
    extension: '.html',
  },
  {
    id: 'text',
    name: 'Plain Text',
    description: 'Download as .txt file',
    extension: '.txt',
  },
  {
    id: 'pdf',
    name: 'PDF',
    description: 'Download as PDF document',
    extension: '.pdf',
  },
]

const publishOptions: ExportOption[] = [
  {
    id: 'wordpress',
    name: 'WordPress',
    description: 'Copy as WordPress block format',
  },
  {
    id: 'medium',
    name: 'Medium',
    description: 'Copy as Medium-compatible HTML',
  },
]

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

function useExportMenuView({
  content,
  onExportStart,
  onExportComplete,
  className = '',
  disabled = false,
}: ExportMenuProps) {
  const [loading, setLoading] = useState<ExportFormat | null>(null)
  const [copied, setCopied] = useState<ExportFormat | null>(null)
  // Downloads and publishing formats go through /export, which is Starter and
  // up. Copying the text needs no export, so a Free user keeps that.
  const exportsLocked = usePlanFeature('export_formats') === 'locked'
  const downloadOptions = exportsLocked
    ? exportOptions.filter((option) => option.id === 'clipboard')
    : exportOptions

  const getFilename = (extension: string): string => {
    const sanitizedTitle = content.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 50)
    return `${sanitizedTitle || 'export'}${extension}`
  }

  const downloadFile = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const copyToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        return true
      } else {
        // Fallback for older browsers
        const textArea = document.createElement('textarea')
        textArea.value = text
        textArea.style.position = 'fixed'
        textArea.style.left = '-9999px'
        textArea.style.top = '-9999px'
        document.body.appendChild(textArea)
        textArea.focus()
        textArea.select()
        const success = document.execCommand('copy')
        document.body.removeChild(textArea)
        return success
      }
    } catch (err) {
      console.error('Failed to copy to clipboard:', err)
      return false
    }
  }

  const handleExport = async (format: ExportFormat) => {
    if (loading || disabled) return

    setLoading(format)
    setCopied(null)
    onExportStart?.()

    try {
      let success = false

      switch (format) {
        case 'clipboard': {
          success = await copyToClipboard(content.content)
          if (success) {
            setCopied(format)
            setTimeout(() => setCopied(null), 2000)
          }
          break
        }

        case 'markdown': {
          const response = await fetch(`${API_BASE_URL}/export/markdown`, {
            method: 'POST',
            headers: await getDefaultHeaders(),
            body: JSON.stringify({
              title: content.title,
              content: content.content,
              content_type: content.type,
              metadata: content.metadata,
            }),
          })
          if (response.ok) {
            const blob = await response.blob()
            downloadFile(blob, getFilename('.md'))
            success = true
          }
          break
        }

        case 'html': {
          const response = await fetch(`${API_BASE_URL}/export/html`, {
            method: 'POST',
            headers: await getDefaultHeaders(),
            body: JSON.stringify({
              title: content.title,
              content: content.content,
              content_type: content.type,
              metadata: content.metadata,
            }),
          })
          if (response.ok) {
            const blob = await response.blob()
            downloadFile(blob, getFilename('.html'))
            success = true
          }
          break
        }

        case 'text': {
          const response = await fetch(`${API_BASE_URL}/export/text`, {
            method: 'POST',
            headers: await getDefaultHeaders(),
            body: JSON.stringify({
              title: content.title,
              content: content.content,
              content_type: content.type,
              metadata: content.metadata,
            }),
          })
          if (response.ok) {
            const blob = await response.blob()
            downloadFile(blob, getFilename('.txt'))
            success = true
          }
          break
        }

        case 'pdf': {
          const response = await fetch(`${API_BASE_URL}/export/pdf`, {
            method: 'POST',
            headers: await getDefaultHeaders(),
            body: JSON.stringify({
              title: content.title,
              content: content.content,
              content_type: content.type,
              metadata: content.metadata,
            }),
          })
          if (response.ok) {
            const blob = await response.blob()
            downloadFile(blob, getFilename('.pdf'))
            success = true
          }
          break
        }

        case 'wordpress': {
          const response = await fetch(`${API_BASE_URL}/export/wordpress`, {
            method: 'POST',
            headers: await getDefaultHeaders(),
            body: JSON.stringify({
              title: content.title,
              content: content.content,
              content_type: content.type,
              metadata: content.metadata,
            }),
          })
          if (response.ok) {
            const data = (await response.json()) as { content: string }
            success = await copyToClipboard(data.content)
            if (success) {
              setCopied(format)
              setTimeout(() => setCopied(null), 2000)
            }
          }
          break
        }

        case 'medium': {
          const response = await fetch(`${API_BASE_URL}/export/medium`, {
            method: 'POST',
            headers: await getDefaultHeaders(),
            body: JSON.stringify({
              title: content.title,
              content: content.content,
              content_type: content.type,
              metadata: content.metadata,
            }),
          })
          if (response.ok) {
            const data = (await response.json()) as { content: string }
            success = await copyToClipboard(data.content)
            if (success) {
              setCopied(format)
              setTimeout(() => setCopied(null), 2000)
            }
          }
          break
        }
      }

      onExportComplete?.(format, success)
    } catch (error) {
      console.error(`Export failed for format ${format}:`, error)
      onExportComplete?.(format, false)
    } finally {
      setLoading(null)
    }
  }

  return (
    <Menu as="div" className={`relative inline-block text-left ${className}`}>
      <span className="sr-only" role="status">
        {copied ? 'Copied to clipboard' : ''}
      </span>
      <Menu.Button
        disabled={disabled}
        className="cta-secondary h-10 rounded-xs px-4"
      >
        Export
      </Menu.Button>

      <Transition
        as={Fragment}
        enter="transition ease-out duration-100"
        enterFrom="transform opacity-0 scale-95"
        enterTo="transform opacity-100 scale-100"
        leave="transition ease-in duration-75"
        leaveFrom="transform opacity-100 scale-100"
        leaveTo="transform opacity-0 scale-95"
      >
        <Menu.Items className="absolute right-0 z-20 mt-2 w-64 origin-top-right rounded-xs bg-card border border-foreground divide-y divide-border">
          {/* Download options */}
          <div className="p-1">
            <div className="px-3 py-2">
              <p className="font-bold">
                Download
              </p>
            </div>
            {downloadOptions.map((option) => (
              <Menu.Item key={option.id}>
                {({ active }) => (
                  <button
                    onClick={() => handleExport(option.id)}
                    disabled={loading !== null}
                    className={`${
                      active ? 'bg-muted' : ''
                    } group flex w-full items-center gap-3 rounded-xs px-3 py-2 text-sm transition-colors disabled:opacity-50`}
                  >
                    <span className="flex-1 text-left">
                      <span
                        className="block font-semibold"
                      >
                        {copied === option.id
                          ? 'Copied!'
                          : loading === option.id
                            ? 'Preparing…'
                            : option.name}
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {option.description}
                      </span>
                    </span>
                  </button>
                )}
              </Menu.Item>
            ))}
          </div>

          {exportsLocked && (
            <div className="p-1">
              <Menu.Item>
                <Link
                  href="/pricing"
                  className="group flex w-full items-start gap-3 rounded-xs px-3 py-2 text-sm text-foreground transition-colors data-focus:bg-muted"
                >
                  <span className="flex-1 text-left">
                    <span className="block font-medium">Exports are on Starter and Pro</span>
                    <span className="block text-sm text-muted-foreground">
                      Upgrade to download Markdown, HTML, text or PDF, or copy for WordPress and Medium.
                    </span>
                  </span>
                </Link>
              </Menu.Item>
            </div>
          )}

          {/* Publishing options */}
          {!exportsLocked && <div className="p-1">
            <div className="px-3 py-2">
              <p className="font-bold">
                Copy for Publishing
              </p>
            </div>
            {publishOptions.map((option) => (
              <Menu.Item key={option.id}>
                {({ active }) => (
                  <button
                    onClick={() => handleExport(option.id)}
                    disabled={loading !== null}
                    className={`${
                      active ? 'bg-muted' : ''
                    } group flex w-full items-center gap-3 rounded-xs px-3 py-2 text-sm transition-colors disabled:opacity-50`}
                  >
                    <span className="flex-1 text-left">
                      <span
                        className="block font-semibold"
                      >
                        {copied === option.id
                          ? 'Copied!'
                          : loading === option.id
                            ? 'Preparing…'
                            : option.name}
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {option.description}
                      </span>
                    </span>
                  </button>
                )}
              </Menu.Item>
            ))}
          </div>}
        </Menu.Items>
      </Transition>
    </Menu>
  )
}

export default function ExportMenu(props: ExportMenuProps) {
  return useExportMenuView(props)
}
