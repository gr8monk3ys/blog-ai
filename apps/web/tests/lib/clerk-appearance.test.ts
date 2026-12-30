import { describe, expect, it } from 'vitest'

import { clerkAppearance } from '../../lib/clerk-appearance'

/**
 * Tailwind 4 emits its utilities inside a cascade layer, and Clerk injects its
 * own styles unlayered, so an unlayered rule wins whatever its specificity.
 * Class names handed to `appearance.elements` (`w-full`, `bg-transparent`)
 * were therefore dead: Clerk's 25rem card kept its shadow, sat offset inside
 * the page's sheet on desktop and ran off the right edge of a 390px phone.
 * Clerk applies style objects with its own styles, so those do take effect.
 */
describe('Clerk appearance', () => {
  it('styles elements with objects, never Tailwind class names', () => {
    for (const [element, value] of Object.entries(clerkAppearance.elements)) {
      expect(typeof value, `elements.${element}`).toBe('object')
    }
  })

  it('makes the card fill the sheet it sits on, with no box of its own', () => {
    const { rootBox, cardBox, card } = clerkAppearance.elements
    expect(rootBox).toMatchObject({ width: '100%' })
    expect(cardBox).toMatchObject({ width: '100%', maxWidth: '100%', boxShadow: 'none' })
    expect(card).toMatchObject({ boxShadow: 'none', padding: 0 })
  })
})
