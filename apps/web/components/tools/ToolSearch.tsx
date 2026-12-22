'use client'

import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { inputClassName } from '../ui/Input'

interface ToolSearchProps {
  searchQuery: string
  onSearchChange: (query: string) => void
  resultCount?: number
}

export default function ToolSearch({
  searchQuery,
  onSearchChange,
  resultCount,
}: ToolSearchProps) {
  const handleClear = () => {
    onSearchChange('')
  }

  return (
    <div>
      <label htmlFor="tool-search" className="font-semibold">
        Search tools
      </label>
      <div className="relative mt-2 max-w-xl">
        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
          <MagnifyingGlassIcon className="size-5 text-muted-foreground" aria-hidden="true" />
        </div>
        <input
          name="searchQuery"
          autoComplete="off"
          id="tool-search"
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className={`${inputClassName} h-12 pl-10 pr-12 text-base`}
        />
        {searchQuery && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground transition-colors hover:text-foreground"
            aria-label="Clear search"
          >
            <XMarkIcon className="size-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Result count, with aria-live for screen reader announcements. */}
      {searchQuery && resultCount !== undefined && (
        <p className="mt-3 text-muted-foreground" aria-live="polite" aria-atomic="true">
          {resultCount === 0 ? (
            <span>No tools found matching &ldquo;{searchQuery}&rdquo;</span>
          ) : (
            <span>
              Found {resultCount} {resultCount === 1 ? 'tool' : 'tools'} matching
              &ldquo;{searchQuery}&rdquo;
            </span>
          )}
        </p>
      )}
    </div>
  )
}
