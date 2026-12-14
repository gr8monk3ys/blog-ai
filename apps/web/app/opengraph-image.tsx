import { ImageResponse } from 'next/og'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { MARK_PATH } from '../components/brand/Logo'

// Node.js runtime, not edge: nothing here is request-dependent, so Next
// prerenders the card at build time and no function ships for it.
export const alt = 'Blog AI — write your voice down once. Every post meets the standard.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// The notebook's stationery, as literal values: @vercel/og renders no CSS
// variables. Page #ffffff, ink #0d0d0d, muted #5c5c5c, ultramarine #2432ff —
// the same tokens as app/globals.css.
const PAGE = '#ffffff'
const INK = '#0d0d0d'
const INK_MUTED = '#5c5c5c'
const FIELD = '#2432ff'

// @vercel/og needs a static TTF/WOFF, not the variable woff2 the pages use.
// The @fontsource packages are hoisted to the workspace root by Bun, so the
// build (cwd apps/web) finds them two directories up; a cwd at the repo root
// finds them directly.
function fontFile(relative: string): string {
  for (const base of [process.cwd(), join(process.cwd(), '..', '..')]) {
    const candidate = join(base, 'node_modules', relative)
    if (existsSync(candidate)) return candidate
  }
  throw new Error(`opengraph-image: font not found in node_modules: ${relative}`)
}

export default async function Image() {
  const [displayFont, bodyFont] = await Promise.all([
    readFile(fontFile('@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-800-normal.woff')),
    readFile(fontFile('@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-600-normal.woff')),
  ])

  // A page of the standards manual: running head, the 1.0 numeral and the
  // headline on white, and the ultramarine field as a full-height band.
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', backgroundColor: PAGE, color: INK }}>
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '56px 64px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              paddingBottom: 18,
              borderBottom: `2px solid ${INK}`,
              fontFamily: 'Schibsted Grotesk',
              fontWeight: 600,
              fontSize: 22,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
            }}
          >
            <svg width={30} height={30} viewBox="0 0 24 24">
              <path fill={FIELD} fillRule="evenodd" d={MARK_PATH} />
            </svg>
            <span>Blog AI — Voice standards</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div
              style={{
                fontFamily: 'Schibsted Grotesk Display',
                fontSize: 120,
                fontWeight: 800,
                lineHeight: 0.85,
                letterSpacing: '-6px',
                color: FIELD,
              }}
            >
              1.0
            </div>
            <div
              style={{
                display: 'flex',
                marginTop: 28,
                fontFamily: 'Schibsted Grotesk Display',
                fontSize: 64,
                fontWeight: 800,
                lineHeight: 1,
                letterSpacing: '-2px',
                maxWidth: 760,
              }}
            >
              Write your voice down once. Every post meets the standard.
            </div>
          </div>
          <div
            style={{
              display: 'flex',
              fontFamily: 'Schibsted Grotesk',
              fontWeight: 600,
              fontSize: 22,
              color: INK_MUTED,
            }}
          >
            Free voice check · 3 posts free
          </div>
        </div>
        <div style={{ width: 220, height: '100%', backgroundColor: FIELD, display: 'flex' }} />
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Schibsted Grotesk Display', data: displayFont, weight: 800, style: 'normal' },
        { name: 'Schibsted Grotesk', data: bodyFont, weight: 600, style: 'normal' },
      ],
    }
  )
}
