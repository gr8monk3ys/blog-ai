---
name: Blog AI
description: Brand voice written down as a standard, and every post checked against it.
colors:
  ultramarine: "#2432ff"
  ultramarine-deep: "#3038a6"
  ultramarine-wash: "#f0f1ff"
  field: "#2432ff"
  field-ink: "#ffffff"
  page-white: "#ffffff"
  ink: "#0d0d0d"
  specimen-grey: "#ededed"
  caption-grey: "#5c5c5c"
  hairline: "#dbdbdb"
  input-edge: "#757575"
  scrim: "#0a0a0a"
  destructive: "#a71b1b"
  success: "#107535"
  warning: "#935f06"
  info: "#0950c3"
  night-page: "#0d0d0d"
  night-ink: "#f5f5f5"
  night-card: "#141414"
  night-ultramarine: "#8f96ff"
  night-ultramarine-deep: "#323885"
  night-specimen: "#212121"
  night-caption: "#b3b3b3"
  night-hairline: "#333333"
  night-input-edge: "#858585"
  night-wash: "#181b39"
typography:
  numeral-opening:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(5rem, 14vw, 11rem)"
    fontWeight: 800
    lineHeight: 0.78
    letterSpacing: "-0.05em"
  numeral-chapter:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(4rem, 11vw, 9rem)"
    fontWeight: 800
    lineHeight: 0.8
    letterSpacing: "-0.05em"
  display:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(2.5rem, 5.6vw, 4.5rem)"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(1.9rem, 3.6vw, 3.25rem)"
    fontWeight: 750
    lineHeight: 1.04
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(1.55rem, 2.4vw, 2.25rem)"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  card-title:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, Helvetica Neue, Arial, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 650
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  subsection:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, Helvetica Neue, Arial, sans-serif"
    fontSize: "1.075rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  figure-score:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, Helvetica Neue, Arial, sans-serif"
    fontSize: "clamp(4.5rem, 10vw, 7.5rem)"
    fontWeight: 800
    lineHeight: 0.85
    letterSpacing: "-0.04em"
    fontFeature: "\"tnum\" 1"
  figure-price:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, Helvetica Neue, Arial, sans-serif"
    fontSize: "3.75rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.04em"
    fontFeature: "\"tnum\" 1"
  body:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, Segoe UI, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, Segoe UI, Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    letterSpacing: "0.08em"
  code:
    fontFamily: "IBM Plex Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
rounded:
  none: "0px"
spacing:
  gutter-mobile: "16px"
  gutter-tablet: "24px"
  gutter-desktop: "32px"
  column-gap: "24px"
  row: "24px"
  panel: "32px"
  section: "64px"
  section-wide: "112px"
components:
  button-primary:
    backgroundColor: "{colors.ultramarine}"
    textColor: "{colors.page-white}"
    rounded: "{rounded.none}"
    padding: "0 28px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.page-white}"
  button-secondary:
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0 28px"
    height: "48px"
  button-secondary-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.page-white}"
  button-on-field:
    backgroundColor: "{colors.field-ink}"
    textColor: "{colors.field}"
    rounded: "{rounded.none}"
    padding: "0 28px"
    height: "48px"
  button-on-field-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.page-white}"
  input-field:
    backgroundColor: "{colors.page-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "10px 12px"
  input-on-field:
    backgroundColor: "{colors.field-ink}"
    textColor: "{colors.field}"
    rounded: "{rounded.none}"
    padding: "10px 12px"
  field-panel:
    backgroundColor: "{colors.field}"
    textColor: "{colors.field-ink}"
    rounded: "{rounded.none}"
    padding: "{spacing.panel}"
  running-head:
    backgroundColor: "{colors.page-white}"
    textColor: "{colors.ink}"
    height: "72px"
---

# Design System: Blog AI

## Overview

**Creative North Star: "The Brand Standards Manual"**

Blog AI is drawn as a corporate identity standards manual: the document a company writes once so every later piece of work can be checked against it. That is the product's job, so it is also the page's form. White pages, near-black type, and one ultramarine that either marks a single word or action, or owns an entire region outright. Specimen grey holds the recessed blocks. Nothing else carries colour.

The manual is numbered, and the numbering is its navigation. Chapters run 1.0 to 5.0, each opened by a heavy 2px rule and a very large ultramarine numeral, with sub-sections (1.0.1, 3.2, 5.1.3) in small tracked captions. Content sits on a 12-column grid with visible hairlines: rules are drawn, not implied. One neo-grotesque family, set big, heavy and tight for headings and figures, plain at body size. Corners are square, there are no shadows and no gradients; hierarchy comes from rule weight, type size and the field.

The world explicitly replaces the cream-paper "manuscript" (Iron Gall ink, Fraunces) and refuses the stock AI-writer hero: gradient, split screenshot, logo bar, three feature cards.

**Key Characteristics:**
- White page, near-black ink, one ultramarine (#2432ff) used as a mark or as a whole field.
- Chapter numerals 1.0 to 5.0 at very large size in ultramarine, over a 2px foreground rule.
- Do/Don't tables with the Don't column struck through in ultramarine.
- Spec rows on hairlines: label, value, mark.
- Square corners everywhere, no shadows, no gradients, no blur.
- Tabular figures on numbers only.
- Scroll-driven motion that draws rules and numerals in, gated on support and reduced motion.

## Colors

One saturated blue against pure neutrals; every other hue is a status signal.

### Primary
- **Standards Ultramarine** (#2432ff, `hsl(236 100% 57%)`): the one colour. As a mark it is links, the filled button, chapter numerals, the plan's post count, check icons, and the strike through a Don't. 7.1:1 on white, and white on it is 7.1:1. At night the mark lightens to **Night Ultramarine** (#8f96ff, 7.4:1 on the night page) with near-black text on filled buttons.
- **The Field** (#2432ff, white text): ultramarine as a region rather than a mark. It owns the free voice-check panel, the closing band on home and pricing, and the Team plan column (from `md` up). The field does not change at night: it stays saturated, with white type, in both themes.
- **Deep Ultramarine** (#3038a6; night #323885): secondary fill, white text on it.
- **Ultramarine Wash** (#f0f1ff; night #181b39): the accent surface, for hover and selected states that need a tint rather than a fill.

### Neutral
- **Page White** (#ffffff) and **Ink** (#0d0d0d): the page and its type. At night they invert to **Night Page** (#0d0d0d), **Night Card** (#141414) and **Night Ink** (#f5f5f5).
- **Specimen Grey** (#ededed; night #212121): the swatch block. The procedure chapter (3.0) sits on it full-bleed; disabled controls use it.
- **Caption Grey** (#5c5c5c; night #b3b3b3): secondary text, captions, struck Don'ts.
- **Hairline** (#dbdbdb; night #333333): 1px dividers between rows.
- **Input Edge** (#757575; night #858585): the border of a text field, dark enough to clear 3:1.
- **Scrim** (#0a0a0a at 40%, 60% at night): the only thing that sits between a modal and the page.

### Status
Destructive (#a71b1b), Success (#107535), Warning (#935f06) and Info (#0950c3), with lighter night values. They appear as text, a 1px outlined notice, or a 10 to 15% wash; never as decoration.

### Named Rules
**The One Field Rule.** Ultramarine is either a mark (a word, a numeral, a button, a strike) or a field that owns a whole region edge to edge. It is never a tint behind content, a gradient, a glow, or a half-filled card. Type on the field is always white.

**The Token Hue Rule.** Colour goes through the tokens. Raw Tailwind hues (`gray-600`, `emerald-500`) are retired and ratcheted to zero; status goes through `success`, `warning`, `info` and `destructive`.

## Typography

**Display Font:** Schibsted Grotesk (variable, 400 to 900), with ui-sans-serif, system-ui, Helvetica Neue, Arial
**Body Font:** Schibsted Grotesk, the same file, with ui-sans-serif, system-ui, Segoe UI, Arial
**Label/Mono Font:** IBM Plex Mono, for code and data only

**Character:** One neo-grotesque in two voices: heavy (600 to 800) and tightly tracked for numerals, headings and figures; regular for running text. The contrast is weight and size, not a second family.

### Hierarchy
- **Opening numeral** (800, clamp(5rem, 14vw, 11rem), 0.78, -0.05em): the page's first chapter number ("1.0" on home, "5.0" on pricing), ultramarine, above the h1.
- **Chapter numeral** (800, clamp(4rem, 11vw, 9rem), 0.8, -0.05em): the numeral in every ruled chapter head, ultramarine. Pricing sub-chapters use a smaller cut (clamp(3rem, 7vw, 5.5rem)).
- **Display** (800, clamp(2.5rem, 5.6vw, 4.5rem), 0.98, -0.035em): the h1 and the closing-band headline, held to about 14 to 16ch.
- **Headline** (750, clamp(1.9rem, 3.6vw, 3.25rem), 1.04): chapter titles and plan names.
- **Title** (700, clamp(1.55rem, 2.4vw, 2.25rem), 1.1): measure names, procedure stages, the field panel heading.
- **Card title** (650, 1.25rem, 1.2) and **Subsection** (600, 1.075rem, 1.3): FAQ questions, tier names, minor heads.
- **Body** (400, 1rem, 1.55): running text, held to 48 to 60ch; lead paragraphs are `text-lg` with relaxed leading in Caption Grey.
- **Label** (600, 0.75rem, 0.08em, uppercase, Caption Grey): the manual's spec line: section references (1.0.1, 3.2, 5.1.3), table captions, counts, Pass/Off marks. It is the body family, not mono.
- **Figures**: the voice-check score (800, clamp(4.5rem, 10vw, 7.5rem)) and prices (800, 3.75rem on pricing, 3rem on home), both tabular.

Every heading is 750 by default with -0.025em tracking and balanced wrapping; the scale utilities step weight down as size falls (800, 750, 700, 650, 600).

### Named Rules
**The One Family Rule.** Schibsted Grotesk carries everything. The display cut belongs to h1 to h6, the type-scale utilities, the wordmark, and numerals, prices and scores marked `data-voice="display"`. Anything else in the display face fails the design check.

**The Tabular Numbers Rule.** `tabular-nums` goes on the numbers that must line up: scores, prices, post counts, comparison cells, character counters. Never globally: this family's `tnum` also spaces punctuation.

## Layout

A 12-column grid in a 1280px container (`max-w-7xl`), with 16px, 24px and 32px side gutters at mobile, `sm` and `lg`, and a 24px column gap. Chapters breathe: 64px of vertical padding, 112px from `lg`.

The chapter head is the layout's spine: numeral in columns 1 to 3, title in columns 4 to 12, and the chapter's content indented to start at column 4, so the numeral column stays open down the page. The first viewport splits 7/5: the opening numeral, h1, lead paragraph and Do/Don't table on the left; the full-height field panel holding the free check on the right. The procedure chapter keeps a sticky 3-column note beside a 9-column numbered list. Pricing puts the three plans in three ruled columns, divided by 1px vertical rules, under a 2px top rule.

Below `md` every span collapses to 12 columns, the chapter numeral stacks above its title, vertical plan dividers become horizontal ones, and the Team column drops its field and reads as plain page. Below `lg` the field panel stacks under the hero.

### Named Rules
**The Chapter Rule.** Every top-level section opens with a ruled head: a 2px foreground top rule, the chapter numeral in ultramarine in columns 1 to 3, the title in 4 to 12. The numbering is the navigation: the running head's links are the chapter numbers ("1.0 Check", "2.0 Standard", "3.0 Procedure").

**The Spec Row Rule.** Lists of facts are rows on rules, not cards: a label-caption reference, a name, a value, separated by 1px rules (foreground for primary rows, Hairline for minor ones). Column heads sit between 2px rules.

## Elevation & Depth

Flat. There are no shadows, no blur and no gradients anywhere, including the sticky running head, which is a solid page-coloured band with a 2px ink rule beneath. Depth is conveyed three ways: rule weight (2px for heads and table edges, 1px for rows), the Specimen Grey band that recesses the procedure chapter, and the ultramarine field, which advances a region by owning it. Modals separate with the scrim, not a shadow.

### Named Rules
**The Flat Manual Rule.** A printed manual has no z-axis. If something needs to stand forward, give it a heavier rule or put it on the field; never a shadow, a blur or a gradient.

## Shapes

Square corners everywhere (0px): every radius token in the theme is zeroed, so a stray `rounded-xl` still renders square. `rounded-full` is kept only for avatars and toggles. The mark is a square ultramarine plate with a pilcrow cut through it, in the field colour in both themes. Borders are 1px or 2px solid, never dashed; the only diagonal is the 2px ultramarine strike through a Don't.

### Named Rules
**The Cut Corner Rule.** A manual is cut, not moulded. No rounded cards, pills or soft containers.

## Components

### Buttons
Blunt rectangles that invert on hover.
- **Shape:** square (0px), 48px tall in page bodies (36px in the running head), 28px side padding, 650 weight.
- **Primary (`cta-primary`):** an Ultramarine block with white text; hover inks it to near-black; pressed nudges down 1px. One per view.
- **Secondary (`cta-secondary`):** a 1px ink keyline on the page; hover fills it ink with page-coloured text.
- **On the field:** a white block with ultramarine text, plus a white keyline variant; hover turns the block ink. This is the only button shape on the field.
- **Disabled:** Specimen Grey fill, Caption Grey text, Hairline border.
- **Focus:** the global 2px ultramarine outline at a 2px offset; on the field the outline is white.

### Inputs / Fields
- **On the page (`input-field`):** white fill, 1px Input Edge border, ink text, square. Focus shifts the border toward ultramarine under the global outline; `aria-invalid` turns it destructive.
- **On the field:** reversed: a white sheet with ultramarine text and an ultramarine placeholder, square, with a white focus outline. Character counters sit in label captions at the right of each label.
- **Error:** a 1px outlined notice in the field's own colours, or in Destructive on the page; never a filled red block.

### Navigation (running head)
A sticky 72px band (`header-sheet`): page-coloured, 2px ink rule beneath, no blur. The wordmark (pilcrow plate plus "Blog **AI**", AI in ultramarine, 800 weight) on the left; chapter-numbered links in body size with an ink underline drawn in from the left on hover and on the current page; on the right a theme toggle, the secondary "Sign in" and the primary "Start free". On mobile the links fold into a full-width sheet of hairline-divided rows.

### Field Panel
The free voice check: a full-height Ultramarine region, 24px padding (32px from `sm`), white type. Heading "1.1 Check a draft against your voice", two reversed text fields, the white submit block, and beneath them the empty spec sheet waiting for a result. The same field closes the home and pricing pages as a full-bleed band with a display headline and the white button pair, and fills the Team plan column from `md` up.

### Spec Sheet (signature)
The score returned as a specification: the overall score in very large tabular figures with a superscript "/100", a caption, then Tone, Vocabulary and Structure rows on rules, each with its measured value in tabular figures and a Pass or Off mark in label caps. Before a check every value reads "—". The score counts up over 900ms with an exponential ease-out and jumps straight to its value under reduced motion.

### Do/Don't Table
The voice rule pattern: a two-column table, column heads between 2px ink rules, rows on Hairlines. The Do column is ink; the Don't column is Caption Grey with a 2px ultramarine line-through. A label caption (for example "1.0.1 What the standard covers") sits above it.

### Plan Columns
Three columns under a 2px rule, divided by 1px vertical rules: section reference caption, plan name in headline size, the price in tabular display figures with "/ month" in Caption Grey, the post count in ultramarine, then features on hairline rows with an outline check. The recommended plan (Team) takes the field.

### Motion
Scroll-driven and CSS only, inside `@supports (animation-timeline: view())` and `prefers-reduced-motion: no-preference`; every keyframe ends on the element's resting state, so everything is fully visible without it. A chapter head's rule fades in, its numeral rises behind a clip, ruled rows wipe in left to right, the procedure draws a 3px ultramarine spine down its stages, and the closing field rises from its bottom edge. Elsewhere only state moves: colour transitions at 150ms and the link underline at 240ms on `cubic-bezier(0.16, 1, 0.3, 1)`. Under reduced motion all durations collapse to 0.01ms; loading indicators slow to 3s rather than stop.

## Do's and Don'ts

### Do:
- **Do** open every top-level section with the ruled chapter head: 2px foreground rule, ultramarine numeral, title from column 4.
- **Do** let the ultramarine field own whole regions (the free check, the closing band, the recommended plan), with white type and white buttons on it.
- **Do** set facts as spec rows on hairlines, and voice rules as Do/Don't tables with the Don't struck through in ultramarine.
- **Do** put `tabular-nums` on every number that must line up, and mark display-face numerals, prices and scores with `data-voice="display"`.
- **Do** keep corners square (0px) and separate with rules, the specimen grey band, or the scrim.
- **Do** gate any new motion behind `@supports` and `prefers-reduced-motion: no-preference`, ending on the resting state.

### Don't:
- **Don't** use shadows, blur, or gradients, including on the running head.
- **Don't** tint, wash or partially fill with ultramarine; it is a mark or a full field.
- **Don't** apply tabular figures globally; this family's `tnum` also spaces punctuation.
- **Don't** use rounded cards, pills or soft containers, or raw Tailwind palette hues.
- **Don't** build the AI-writer hero: gradient, split product screenshot, logo bar, three feature cards.
- **Don't** reintroduce the manuscript world: cream paper, Iron Gall ink, Fraunces.

## Enforcement

The mechanically checkable rules fail the build. `scripts/check-design-system.mjs` runs in CI as part of `bun run verify:web` (after lint, before the type check); run it locally with:

```bash
bun run design:check                         # grouped, readable report
node scripts/check-design-system.mjs --json  # machine output
```

It reads `apps/web/app/**/*.tsx`, `apps/web/components/**/*.tsx` and `apps/web/types/*.ts` and enforces (script rule IDs predate this world and are kept as identifiers):

| Rule ID        | Rule here                | What fails                                                                                                   |
| -------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `palette`      | The Token Hue Rule       | `bg-/text-/border-/…-{red,…,rose}-NNN`. _Guarded by the ratchet._                                             |
| `flat-paper`   | The Flat Manual Rule     | `shadow-{2xs…2xl}` or an arbitrary `shadow-[…]`. _Guarded._                                                  |
| `no-gradient`  | The Flat Manual Rule     | `bg-linear-*`, `bg-radial`, `bg-conic`, or a `*-gradient(` in markup. _Guarded._                             |
| `one-glass`    | The Flat Manual Rule     | `backdrop-blur`. _Guarded._                                                                                  |
| `serif-speaks` | The One Family Rule      | `font-display` on anything but `h1`–`h6`, a `*Title` primitive, or an element with `data-voice="display"`. _Active._ |
| `tiny-font`    | Typography → Label       | `text-[Npx]` below 12px. _Guarded._                                                                          |
| `no-entrance`  | Components → Motion      | A framer-motion `initial={{ opacity: 0` mount reveal. _Guarded._                                             |

A guarded rule still has retired call sites; the `LEGACY` ratchet at the top of the script counts them and the count may only fall. Lower a baseline in the PR that removes call sites; at zero, delete the entry and the hard rule takes over. Genuine exceptions go in the script's `ALLOWLIST`, one entry per exception with a reason.

Contrast is tested, not trusted: `apps/web/tests/lib/design-tokens.test.ts` reads the HSL triplets from `apps/web/app/globals.css` and asserts every text/ground pair clears WCAG AA in both themes, pins the ultramarine hexes and ratios, and checks the page neutrals. `apps/web/tests/lib/fonts.test.ts` checks that every font file in `apps/web/lib/fonts.ts` exists. Rendered contrast runs in `bun run lighthouse:ci` (`scripts/check-lighthouse-score.mjs`, `scripts/check-dark-mode-a11y.mjs`).

What is not checked is not thereby allowed: the chapter heads, the one-field rule and the one-primary-button-per-view rule still need a human eye.
