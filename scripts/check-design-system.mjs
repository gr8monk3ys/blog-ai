#!/usr/bin/env node
/* global console, process */
/**
 * check-design-system.mjs — make DESIGN.md fail the build the way TypeScript does.
 *
 * DESIGN.md says what Blog AI looks like and what it refuses to look like.
 * Prose does not fail CI, so the rules a regex can see are checked here.
 * Zero dependencies, plain Node, one pass over apps/web/{app,components}/**\/*.tsx
 * and apps/web/types/*.ts (class strings live there too).
 *
 *   node scripts/check-design-system.mjs          human-readable report
 *   node scripts/check-design-system.mjs --json   machine output
 *
 * Exit 0 when clean, 1 when any rule fires.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WEB = join(ROOT, 'apps', 'web')
const SCAN = [
  { dir: join(WEB, 'app'), ext: '.tsx' },
  { dir: join(WEB, 'components'), ext: '.tsx' },
  { dir: join(WEB, 'types'), ext: '.ts' },
]

/* ------------------------------------------------------------------ policy */

/**
 * Every Tailwind hue is off-system: colour goes through the tokens, and status
 * through text-success / text-warning / text-info / text-destructive.
 */
const PALETTE_FAMILIES = [
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'emerald',
  'slate',
  'gray',
  'zinc',
  'neutral',
  'stone',
  'violet',
  'purple',
  'indigo',
  'blue',
  'sky',
  'cyan',
  'teal',
  'fuchsia',
  'pink',
  'rose',
]

const PALETTE_PREFIXES =
  'bg|text|border|from|to|via|ring|shadow|placeholder|divide|outline|fill|stroke|decoration|accent|caret'

/**
 * Documented exemptions. One entry per exemption, one line saying WHY it is
 * data (or a sanctioned singleton) rather than styling. Changing what is
 * allowed is a one-line edit here — never a change to a rule's regex.
 *
 *   rule   which rule the exemption applies to
 *   file   repo-relative path, forward slashes
 *   block  optional: only inside this named declaration (`const NAME = ...`)
 *   lines  optional: only these 1-based line numbers
 *   limit  optional: exempt at most this many hits
 */
const ALLOWLIST = [
  {
    rule: 'no-gradient',
    file: 'apps/web/app/opengraph-image.tsx',
    limit: 2,
    why: 'the board’s printed grid, drawn without the stylesheet',
  },
  {
    rule: 'no-gradient',
    file: 'apps/web/app/global-error.tsx',
    limit: 2,
    why: 'the board’s printed grid, drawn without the stylesheet',
  },
]

const RULES = {
  palette: {
    title: 'Hardcoded Tailwind palette utilities',
    doc: 'DESIGN.md → Colour. Route every colour through the tokens; status is text-success / text-warning / text-info / text-destructive.',
  },
  shadow: {
    title: 'Shadow or blur',
    doc: 'DESIGN.md → Shape and depth. Paper is flat: use a hairline, the 2px rule or the scrim.',
  },
  'no-gradient': {
    title: 'Gradient fill or text',
    doc: 'DESIGN.md → Colour. The board’s printed grid is the only gradient; use the `board` utility.',
  },
  'one-voice': {
    title: 'A second typeface, an uppercase label or wide tracking',
    doc: 'DESIGN.md → Type. One family in sentence case; mono is for code and URLs only.',
  },
  'cut-paper': {
    title: 'A corner bigger than the system’s',
    doc: 'DESIGN.md → Shape and depth. Sheets are square and controls are rounded-xs; rounded-full is for round avatars.',
  },
  'tiny-font': {
    title: 'Literal font size below 12px',
    doc: 'DESIGN.md → Type. Body and forms are 16px; nothing goes under 12px.',
  },
  'no-entrance': {
    title: 'Content animates itself in',
    doc: 'DESIGN.md → Motion. The first paint is the last.',
  },
}

/* ------------------------------------------------------------------- files */

function walk(dir, ext, out = []) {
  let entries
  try {
    entries = readdirSync(dir)
  } catch {
    return out
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry === '.next' || entry.startsWith('.')) continue
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) walk(full, ext, out)
    else if (entry.endsWith(ext) && !entry.endsWith('.d.ts')) out.push(full)
  }
  return out
}

const cache = new Map()
function read(absPath) {
  let hit = cache.get(absPath)
  if (!hit) {
    const text = readFileSync(absPath, 'utf8')
    hit = { text, lines: text.split('\n') }
    cache.set(absPath, hit)
  }
  return hit
}

// Forward slashes on every platform: ALLOWLIST entries are written with "/",
// and on Windows `relative()` returns "\".
const rel = (absPath) => relative(ROOT, absPath).split('\\').join('/')

/* --------------------------------------------------------------- allowlist */

/**
 * Line range [start, end] of `const NAME = ...` / `function NAME(...)`, found by
 * bracket matching. For a `const` the count starts at the `=` so a multi-line
 * type annotation does not close the block early; for a `function` it starts
 * at the declaration line, so the parameter list balances out.
 */
function blockRange(lines, name) {
  const head = new RegExp(
    `^\\s*(?:export\\s+)?(?:async\\s+)?(?:const|let|var|function)\\s+${name}\\b`
  )
  const start = lines.findIndex((line) => head.test(line))
  if (start === -1) return null
  const isBinding = /^\s*(?:export\s+)?(?:const|let|var)\b/.test(lines[start])

  let depth = 0
  let counting = !isBinding
  for (let i = start; i < lines.length; i++) {
    const line = lines[i]
    for (let c = 0; c < line.length; c++) {
      const ch = line[c]
      if (!counting) {
        if (
          ch === '=' &&
          !'=><!'.includes(line[c + 1] ?? '') &&
          !'=><!'.includes(line[c - 1] ?? '')
        )
          counting = true
        continue
      }
      if (ch === '{' || ch === '(' || ch === '[') depth++
      else if (ch === '}' || ch === ')' || ch === ']') depth--
    }
    if (counting && depth <= 0 && i > start) return [start + 1, i + 1]
    if (counting && depth <= 0 && i === start && /[)}\]]/.test(line)) return [start + 1, i + 1]
  }
  return [start + 1, lines.length]
}

const rangeCache = new Map()
const used = new Map()

function take(entry) {
  const count = (used.get(entry) ?? 0) + 1
  used.set(entry, count)
  if (entry.limit === undefined) return entry
  return count <= entry.limit ? entry : null
}

function isAllowed(rule, file, line, lines) {
  for (const entry of ALLOWLIST) {
    if (entry.rule !== rule || entry.file !== file) continue
    if (entry.lines) {
      if (entry.lines.includes(line)) return take(entry)
      continue
    }
    if (entry.block) {
      const key = `${file}::${entry.block}`
      if (!rangeCache.has(key)) rangeCache.set(key, blockRange(lines, entry.block))
      const range = rangeCache.get(key)
      if (range && line >= range[0] && line <= range[1]) return take(entry)
      continue
    }
    return take(entry)
  }
  return null
}

/* ------------------------------------------------------------------- utils */

function* matchLines(lines, regex) {
  for (let i = 0; i < lines.length; i++) {
    regex.lastIndex = 0
    let m
    while ((m = regex.exec(lines[i])) !== null) {
      yield { line: i + 1, match: m[0], text: lines[i] }
      if (m[0] === '') regex.lastIndex++
    }
  }
}

const snippet = (text) => text.trim().replace(/\s+/g, ' ').slice(0, 118)

/* ------------------------------------------------------------------- rules */

const violations = []
function report(rule, file, line, text) {
  violations.push({ rule, file, line, snippet: snippet(text) })
}

const files = SCAN.flatMap(({ dir, ext }) => walk(dir, ext))
function scan(rule, re, { transform } = {}) {
  for (const abs of files) {
    const file = rel(abs)
    const { lines } = read(abs)
    for (const hit of matchLines(lines, re)) {
      const keep = transform ? transform(hit) : hit.match
      if (!keep) continue
      if (isAllowed(rule, file, hit.line, lines)) continue
      report(rule, file, hit.line, `${keep}  —  ${hit.text}`)
    }
  }
}

scan(
  'palette',
  new RegExp(
    `\\b(?:${PALETTE_PREFIXES})-(?:(?:${PALETTE_FAMILIES.join('|')})-[0-9]{2,3}\\b|(?:white|black)(?![\\w-]))`,
    'g'
  )
)
scan(
  'shadow',
  /(?<![\w-])(?:[\w-]+:)*(?:shadow-(?:2xs|xs|sm|md|lg|xl|2xl|\[[^\]]*\])|backdrop-blur(?:-\w+)?)(?![\w-])/g
)
scan(
  'no-gradient',
  /(?<![\w-])(?:[\w-]+:)*(?:bg-linear-|bg-radial|bg-conic)[\w-]*|(?:linear|radial|conic)-gradient\(/g
)
scan('one-voice', /(?<![\w-])(?:font-(?:serif|display)|uppercase|tracking-(?:wide|wider|widest))(?![\w-])/g)
scan('cut-paper', /(?<![\w-])rounded(?:-[trbl]{1,2})?-(?:sm|md|lg|xl|[234]xl)(?![\w-])/g)
scan('tiny-font', /text-\[([0-9]+(?:\.[0-9]+)?)px\]/g, {
  transform(hit) {
    return Number(hit.match.match(/([0-9.]+)px/)[1]) < 12 ? hit.match : null
  },
})
scan('no-entrance', /initial=\{\{\s*opacity:\s*0/g)

/* ------------------------------------------------------------------ output */

const order = Object.keys(RULES)
violations.sort(
  (a, b) =>
    order.indexOf(a.rule) - order.indexOf(b.rule) || a.file.localeCompare(b.file) || a.line - b.line
)

if (process.argv.includes('--json')) {
  const byRule = Object.fromEntries(
    order.map((r) => [r, violations.filter((v) => v.rule === r).length])
  )
  process.stdout.write(
    `${JSON.stringify(
      {
        ok: violations.length === 0,
        filesScanned: files.length,
        total: violations.length,
        rules: order,
        byRule,
        violations,
        allowlist: ALLOWLIST.map((entry) => ({
          rule: entry.rule,
          file: entry.file,
          block: entry.block,
          lines: entry.lines,
          limit: entry.limit,
          why: entry.why,
          applied: used.get(entry) ?? 0,
        })),
      },
      null,
      2
    )}\n`
  )
  process.exit(violations.length === 0 ? 0 : 1)
}

if (violations.length === 0) {
  console.log(`design-system: OK, ${files.length} files, 0 violations`)
  process.exit(0)
}

console.log('')
console.log(`design-system: ${violations.length} violation(s) across ${files.length} files`)
for (const rule of order) {
  const hits = violations.filter((v) => v.rule === rule)
  if (hits.length === 0) continue
  console.log('')
  console.log(`── ${RULES[rule].title}  (${hits.length})`)
  for (const hit of hits) console.log(`   ${hit.file}:${hit.line}  ${hit.snippet}`)
  console.log(`   → ${RULES[rule].doc}`)
}
console.log('')
console.log('Summary:')
for (const rule of order) {
  const count = violations.filter((v) => v.rule === rule).length
  console.log(`   ${String(count).padStart(3)}  ${rule}`)
}
console.log(`   ${String(violations.length).padStart(3)}  total`)
console.log('')
console.log(
  `Genuine data and sanctioned singletons belong in ALLOWLIST at the top of ${rel(
    fileURLToPath(import.meta.url)
  )}: one entry, one reason.`
)
process.exit(1)
