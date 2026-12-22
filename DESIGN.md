---
name: Blog AI
description: A paste-up board. White sheets on non-photo blue, black type, one red pencil.
colors:
  ink: "#101419"
  ink-muted: "#485660"
  sheet: "#ffffff"
  page: "#f4f9fb"
  board: "#d2eaf4"
  grid: "#acdaec"
  tint: "#e6f0f4"
  red-pencil: "#c31d28"
  hairline: "#c1d0d7"
  field-line: "#697e8c"
  night: "#0e151b"
  night-sheet: "#172027"
  night-board: "#15242e"
  night-grid: "#203c4b"
  night-ink: "#eff3f5"
  night-ink-muted: "#acbbc3"
  night-red-pencil: "#f77e86"
  signal-error: "#ab1721"
  signal-success: "#0e673b"
  signal-warning: "#844d06"
  signal-info: "#075a83"
typography:
  display:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.6rem, 6.4vw, 5.4rem)"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2rem, 4.4vw, 3.5rem)"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.035em"
  title:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.5rem, 2.6vw, 2.25rem)"
    fontWeight: 750
    lineHeight: 1.12
    letterSpacing: "-0.028em"
  body:
    fontFamily: "Schibsted Grotesk, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  control: "2px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
    rounded: "{rounded.control}"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "48px"
  input-field:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "44px"
  sheet:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "0px"
---

# Design system: Blog AI

## The idea

**A paste-up board.** Before layout software, a page was made by laying sheets of type on a board printed with a pale blue grid. The blue was chosen because the camera could not see it, and corrections went on in red pencil. Blog AI is where a draft gets checked before it goes out, so it looks like that table: the grid is where you work, the white sheet is the work, and red means an editor touched it.

It replaces The Manuscript (warm paper, Fraunces, blue-black ink, mono labels), which Blog AI shared with two sibling sites and which told a visitor nothing about the product.

Three things carry the identity, and nothing else tries to:

1. **The board.** Non-photo blue with a printed 24px grid (`board`). It sits behind the top of a public page and behind the whole of a working page.
2. **The sheet.** Square white paper (`sheet`) holding the one thing you came for: the form, the draft, the plan table.
3. **The red pencil.** Strikes, insertions, the caret in the wordmark, the line under the page you are on (`mark`).

## Colour

Measured in both themes by `apps/web/tests/lib/design-tokens.test.ts` from the HSL triplets in `apps/web/app/globals.css`.

- **Ink** (`--foreground`, `--primary`) is type, and it is also the filled button, the chosen tab and the focus outline. Action is black here.
- **Red pencil** (`--mark`) is for correction and "you are here". It never fills an area, never marks a button and never stands in for an error.
- **Board and grid** (`--board`, `--grid`) are the only blue. Text over the board is Ink or Ink Muted at 16px and up.
- **Status** (`text-success`, `text-warning`, `text-info`, `text-destructive` and their `-muted` washes) is for status. An error says what went wrong in words as well.
- **Night** is the same board with the lamp off, not an inverted page.

Every colour goes through a token. `bun run design:check` fails on a Tailwind hue (`gray-600`), on `white` and `black`, and on any gradient outside the printed grid.

## Type

One family, **Schibsted Grotesk**, drawn for a newspaper group. Size and weight do the work a second typeface would. It is self-hosted by `apps/web/lib/fonts.ts` and preloaded, because each page's `h1` is what paints last.

- `text-display`: the home page's headline.
- `text-page-title`: one per page. `text-section-title`, `text-card-title` and `text-subsection` step down from it.
- Body is 16px, and forms are 16px too, so a phone does not zoom in on a field.
- Mono is for code, URLs and signatures.
- Sentence case everywhere. No uppercase labels, no wide tracking, no small line above a heading to introduce it.

## Layout

- `AppShell` and `PageTop` build every working page: title, one line that says what the page does, then the work. If the page has a parent, `PageTop` links back to it.
- The thing you act on is on the left and the result is on the right. On a phone the result follows the form.
- Lists are rows divided by a hairline. Tables stay tables. A card grid is for things you compare by looking, like generated images.
- Content is set left. Nothing is centred except a dialog on the screen.
- Grids name their phone column (`grid-cols-1`), or a long word pushes the page sideways.

## Shape and depth

Paper is cut with a knife: sheets are square and controls have a 2px corner. No shadows, no blur. The header is separated by a 2px black rule, and a dialog by the scrim.

## Components

- **Buttons.** `cta-primary` is filled black, one per view. `cta-secondary` is white with a 2px black edge. Everything smaller is a `label-link`: underlined words with a 44px tap height on a phone. A destructive confirm is the outlined button in the error colour, and Cancel has the focus.
- **Fields.** `input-field`, always with a visible label above it. A placeholder is an example, never the label.
- **Choosing.** `FilterBar` for one of a few, with the chosen word set in black. `Toggle` for on or off. Real radios and checkboxes everywhere else.
- **Empty.** `EmptyState` says what goes here and offers the one thing to do about it. No icon.
- **Waiting.** `Working` says what is happening in words.
- **Notices.** `notice` is a sheet with a thick black edge. A toast is a sheet with a thin one.
- **Tags** (`Badge`) are for one status or count.

### Mark and wordmark

The name is typeset live in Schibsted Grotesk 800 with a red caret under the space, the proofreader's sign for "insert here" (`components/brand/Wordmark.tsx`). The mark is a pilcrow cut out of a red plate, the sign for "new paragraph" (`components/brand/Logo.tsx`). It is the favicon and the app icon. `bun run brand:generate` writes every static file from one path; the rules for using them are in `apps/web/public/brand/README.md`.

## Motion

The page does not animate itself in: the first paint is the last. Hover and focus change colour in 150ms. Dialogs fade. Under `prefers-reduced-motion` all of it collapses, except that a loading indicator slows down instead of stopping.

## Words

- Say what the thing does and what to do next. "Your documents didn't load. Drafts are written without them until this is fixed."
- Buttons are verbs that match the result: "Check draft", "Make image".
- No claim the product can't back: no invented counts, no testimonials, no "most popular" without a number behind it. An example is labelled as an example.
- If a request fails, say so. Never fill the page with sample data that looks like the reader's own.

## Refused

- Warm paper with a serif, and near-black with one bright accent. Both are what every generated site looks like.
- Icons in tinted squares, rows of matching cards, pills as decoration, arrows on links, numbered eyebrows.
- A second accent colour, a second typeface, a rounded corner bigger than 2px on anything but a round avatar.
- `--spacing-xs` to `4xl` in `@theme`: in Tailwind v4 they shadow the `max-w-*` scale and collapse layouts.
