'use client'

import { useState, useCallback } from 'react'
import { StarIcon } from '@heroicons/react/24/outline'
import { StarIcon as StarIconSolid } from '@heroicons/react/24/solid'
import { historyApi } from '../../lib/history-api'

interface FavoriteButtonProps {
  contentId: string
  isFavorite: boolean
  onToggle?: (newStatus: boolean) => void
  size?: 'sm' | 'md' | 'lg'
  showLabel?: boolean
  className?: string
}

const sizeClasses = {
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
}

const buttonSizeClasses = {
  sm: 'p-1',
  md: 'p-1.5',
  lg: 'p-2',
}

export default function FavoriteButton({
  contentId,
  isFavorite: initialFavorite,
  onToggle,
  size = 'md',
  showLabel = false,
  className = '',
}: FavoriteButtonProps) {
  const [isFavorite, setIsFavorite] = useState(initialFavorite)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleToggle = useCallback(async () => {
    if (isLoading) return

    setIsLoading(true)
    setError(null)

    // Optimistic update
    const previousState = isFavorite
    setIsFavorite(!isFavorite)

    try {
      const newStatus = await historyApi.toggleFavorite(contentId)
      setIsFavorite(newStatus)
      onToggle?.(newStatus)
    } catch (err) {
      // Revert on error
      setIsFavorite(previousState)
      setError('Failed to update favorite')
      console.error('Failed to toggle favorite:', err)
    } finally {
      setIsLoading(false)
    }
  }, [contentId, isFavorite, isLoading, onToggle])

  return (
    <div className={`inline-flex items-center ${className}`}>
      <button
        type="button"
        onClick={handleToggle}
        disabled={isLoading}
        aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
        aria-pressed={isFavorite}
        className={`
          inline-flex min-h-11 min-w-11 items-center justify-center rounded-xs md:min-h-8 md:min-w-8
          ${buttonSizeClasses[size]} duration-200
          ${
            isFavorite
              ? 'text-mark'
              : 'text-muted-foreground hover:text-foreground'
          }
          ${isLoading ? 'opacity-50 cursor-wait' : 'hover:bg-muted'}
          disabled:cursor-not-allowed
        `}
      >
        <>
          {isFavorite ? (
            <div
              key="filled"
            >
              <StarIconSolid
                className={`${sizeClasses[size]} ${isLoading ? 'animate-pulse' : ''}`}
                aria-hidden="true"
              />
            </div>
          ) : (
            <div
              key="outline"
            >
              <StarIcon
                className={`${sizeClasses[size]} ${isLoading ? 'animate-pulse' : ''}`}
                aria-hidden="true"
              />
            </div>
          )}
        </>

      </button>

      {showLabel && (
        <span
          className={`ml-1.5 text-sm ${
            isFavorite ? 'text-foreground' : 'text-muted-foreground'
          }`}
        >
          {isFavorite ? 'Favorited' : 'Favorite'}
        </span>
      )}

      {/* Error tooltip */}
      <>
        {error && (
          <span
            className="ml-2 text-sm text-destructive"
            role="alert"
          >
            {error}
          </span>
        )}
      </>
    </div>
  )
}
