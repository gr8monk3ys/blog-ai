import { ImageResponse } from 'next/og'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Node.js runtime, not edge: nothing here is request-dependent, so Next
// prerenders the card at build time and no function ships for it.
export const alt = 'Blog AI: drafts your editor doesn’t have to rewrite'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// A white sheet on the layout board, as literal values: @vercel/og renders no
// CSS variables. The same colours as app/globals.css.
const BOARD = '#d2eaf4'
const GRID = '#acdaec'
const INK = '#101419'
const MARK = '#c31d28'

// @vercel/og needs a static WOFF, not the variable woff2 the pages use. The
// package is hoisted to the workspace root by Bun, so the build (cwd apps/web)
// finds it two directories up; a cwd at the repo root finds it directly.
function fontFile(weight: 500 | 800): string {
  const file = `node_modules/@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-${weight}-normal.woff`
  for (const base of [process.cwd(), join(process.cwd(), '..', '..')]) {
    if (existsSync(join(base, file))) return join(base, file)
  }
  throw new Error(`opengraph-image: font not found: ${file}`)
}

export default async function Image() {
  const [medium, heavy] = await Promise.all([readFile(fontFile(500)), readFile(fontFile(800))])

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          padding: '56px 64px',
          backgroundColor: BOARD,
          backgroundImage: `linear-gradient(${GRID} 2px, transparent 2px), linear-gradient(90deg, ${GRID} 2px, transparent 2px)`,
          backgroundSize: '32px 32px',
          fontFamily: 'Schibsted Grotesk',
          color: INK,
        }}
      >
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '52px 60px 48px',
            backgroundColor: '#ffffff',
            border: `2px solid ${INK}`,
          }}
        >
          <div style={{ display: 'flex', fontSize: 44, fontWeight: 800, letterSpacing: '-1.5px' }}>
            Blog
            {/* The proofreader's "insert here", under the space. */}
            <svg width={22} height={52} viewBox="0 0 22 52">
              <path d="M4 50 11 42 18 50" stroke={MARK} strokeWidth={4} fill="none" />
            </svg>
            AI
          </div>

          <div
            style={{
              display: 'flex',
              fontSize: 84,
              fontWeight: 800,
              lineHeight: 1.04,
              letterSpacing: '-3.5px',
            }}
          >
            Drafts your editor doesn’t have to rewrite.
          </div>

          <div style={{ display: 'flex', fontSize: 32, fontWeight: 500, lineHeight: 1.35 }}>
            <span style={{ color: MARK, textDecoration: 'line-through', marginRight: 14 }}>
              Unlock synergy.
            </span>
            It learns your brand’s voice and drafts in it.
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Schibsted Grotesk', data: medium, weight: 500, style: 'normal' },
        { name: 'Schibsted Grotesk', data: heavy, weight: 800, style: 'normal' },
      ],
    }
  )
}
