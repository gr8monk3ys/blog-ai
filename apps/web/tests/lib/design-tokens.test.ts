/**
 * Every text/ground pair the board uses must clear WCAG AA (4.5:1) in both
 * themes, measured from the HSL triplets in app/globals.css rather than
 * trusted from DESIGN.md.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const CSS = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8')

function block(selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = CSS.match(new RegExp(`\\n\\s*${escaped}\\s*\\{([^}]+)\\}`))
  if (!m) throw new Error(`no ${selector} block`)
  const out: Record<string, string> = {}
  for (const line of m[1]!.split('\n')) {
    const kv = line.match(/^\s*(--[\w-]+):\s*([^;]+);/)
    if (kv) out[kv[1]!] = kv[2]!.trim()
  }
  return out
}

function hslToRgb(triplet: string): [number, number, number] {
  const [h = 0, s = 0, l = 0] = triplet.replace(/%/g, '').split(/\s+/).map(Number)
  const S = s / 100
  const L = l / 100
  const k = (n: number) => (n + h / 30) % 12
  const a = S * Math.min(L, 1 - L)
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255)) as [number, number, number]
}

const lum = ([r, g, b]: [number, number, number]) => {
  const c = [r, g, b].map((v) => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
}

const contrast = (a: string, b: string) => {
  const [l1, l2] = [lum(hslToRgb(a)), lum(hslToRgb(b))].sort((x, y) => y - x) as [number, number]
  return (l1 + 0.05) / (l2 + 0.05)
}

const hex = (triplet: string) =>
  `#${hslToRgb(triplet)
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`

/** A token's colour, without its alpha; fails the test when the token is missing. */
function colour(t: Record<string, string>, name: string): string {
  const value = t[name]
  if (value === undefined) throw new Error(`${name} is not defined`)
  return value.split('/')[0]?.trim() ?? value
}

const PAIRS: Array<[string, string, number]> = [
  ['--foreground', '--background', 4.5],
  ['--foreground', '--muted', 4.5],
  ['--card-foreground', '--card', 4.5],
  ['--muted-foreground', '--background', 4.5],
  ['--muted-foreground', '--card', 4.5],
  ['--muted-foreground', '--muted', 4.5],
  ['--primary', '--background', 4.5],
  ['--primary', '--card', 4.5],
  ['--primary', '--muted', 4.5],
  ['--primary-foreground', '--primary', 4.5],
  ['--secondary-foreground', '--secondary', 4.5],
  ['--destructive', '--background', 4.5],
  ['--destructive-foreground', '--destructive', 4.5],
  ['--success', '--background', 4.5],
  ['--warning', '--background', 4.5],
  ['--info', '--background', 4.5],
  ['--accent-foreground', '--accent', 4.5],
  ['--popover-foreground', '--popover', 4.5],
  // Type goes straight on the board, over the grid's lines.
  ['--foreground', '--board', 4.5],
  ['--muted-foreground', '--board', 4.5],
  ['--foreground', '--grid', 4.5],
  ['--destructive', '--card', 4.5],
  ['--destructive', '--board', 4.5],
  ['--success', '--card', 4.5],
  // The red pencil writes words as well as lines.
  ['--mark', '--background', 4.5],
  ['--mark', '--card', 4.5],
  ['--mark', '--board', 4.5],
  // A field's edge is the only thing that says where it is.
  ['--input', '--card', 3],
  ['--ring', '--board', 3],
  ['--ring', '--background', 3], // the focus outline sits on the page, 3:1 is the non-text floor
  ['--border', '--background', 1.15], // a hairline only has to be visible
]

for (const [theme, selector] of [
  ['light', ':root'],
  ['dark', '.dark'],
] as const) {
  describe(`${theme} tokens`, () => {
    const t = block(selector)
    for (const [fg, bg, floor] of PAIRS) {
      it(`${fg} on ${bg} ≥ ${floor}:1`, () => {
        expect(contrast(colour(t, fg), colour(t, bg))).toBeGreaterThanOrEqual(floor)
      })
    }
  })
}

describe('DESIGN.md', () => {
  const light = block(':root')
  const dark = block('.dark')
  const DESIGN = readFileSync(join(process.cwd(), '../../DESIGN.md'), 'utf8')

  it.each([
    ['ink', light, '--foreground'],
    ['ink-muted', light, '--muted-foreground'],
    ['sheet', light, '--card'],
    ['page', light, '--background'],
    ['board', light, '--board'],
    ['grid', light, '--grid'],
    ['red-pencil', light, '--mark'],
    ['signal-error', light, '--destructive'],
    ['signal-success', light, '--success'],
    ['signal-warning', light, '--warning'],
    ['signal-info', light, '--info'],
    ['night', dark, '--background'],
    ['night-sheet', dark, '--card'],
    ['night-board', dark, '--board'],
    ['night-ink', dark, '--foreground'],
    ['night-red-pencil', dark, '--mark'],
  ] as const)('records %s at the hex the stylesheet paints', (name, tokens, token) => {
    const recorded = DESIGN.match(new RegExp(`^  ${name}: "(#[0-9a-f]{6})"$`, 'm'))?.[1]
    expect(recorded).toBe(hex(colour(tokens, token)))
  })
})

describe('retired tokens', () => {
  it('the amber era rgb variables and glass tokens are gone', () => {
    for (const name of [
      '--foreground-rgb',
      '--background-start-rgb',
      '--accent-rgb',
      '--glass-bg',
      '--glass-shadow',
      '--color-primary-700',
      '--color-danger-600',
      '--color-success-600',
    ]) {
      expect(CSS).not.toContain(`${name}:`)
    }
  })

  it('never defines spacing tokens in @theme (they shadow max-w-*)', () => {
    expect(CSS).not.toMatch(/--spacing-(?:xs|sm|md|lg|xl|\dxl):/)
  })

  it('the body is flat paper, not a gradient', () => {
    const body = CSS.match(/\n\s*body\s*\{([^}]+)\}/)
    expect(body).not.toBeNull()
    expect(body![1]).not.toMatch(/gradient/)
    expect(body![1]).toContain('hsl(var(--background))')
  })
})
