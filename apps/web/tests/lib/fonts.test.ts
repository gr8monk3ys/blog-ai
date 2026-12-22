/**
 * Fonts are self-hosted and never fetched at build time. next/font/local
 * reads the files from the hoisted node_modules/@fontsource* packages, so the
 * check is that each referenced file exists and that nothing under apps/web
 * imports next/font/google.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const FONTS_TS = readFileSync(join(ROOT, 'lib/fonts.ts'), 'utf8')

const SCAN_DIRS = ['app', 'components', 'hooks', 'lib']

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : []
  })
}

describe('self-hosted fonts', () => {
  it('references woff2 files that exist on disk', () => {
    const srcs = [...FONTS_TS.matchAll(/(?:src|path):\s*'([^']+\.woff2)'/g)].map((m) => m[1]!)
    expect(srcs.length).toBeGreaterThanOrEqual(1)
    for (const src of srcs) {
      expect({ src, exists: existsSync(join(ROOT, 'lib', src)) }).toEqual({ src, exists: true })
    }
  })

  it('exposes the one voice as a CSS variable, preloaded and swapped in', () => {
    expect(FONTS_TS).toContain("variable: '--font-proof'")
    // Every page's h1 is the LCP element in this face.
    expect(FONTS_TS).toContain('preload: true')
    expect(FONTS_TS).toContain("display: 'swap'")
  })

  it('never imports next/font/google anywhere under apps/web', () => {
    const offenders = SCAN_DIRS.flatMap((d) => walk(join(ROOT, d))).filter((f) =>
      readFileSync(f, 'utf8').includes('next/font/google')
    )
    expect(offenders).toEqual([])
  })

  it('the layout wires the variable onto the document', () => {
    const layout = readFileSync(join(ROOT, 'app/layout.tsx'), 'utf8')
    expect(layout).toContain('fontProof.variable')
  })
})
