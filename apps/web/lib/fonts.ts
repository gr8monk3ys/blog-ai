import localFont from 'next/font/local'

// Self-hosted from the @fontsource packages so the build never fetches a
// font. One family, Schibsted Grotesk, carries both the display and body
// voices from the same variable file (the browser fetches it once); IBM Plex
// Mono is kept for code and data. See DESIGN.md → Typography. The packages are hoisted to the workspace root
// node_modules by Bun, hence the three `..`; tests/lib/fonts.test.ts checks
// that every file below exists.

export const fontDisplay = localFont({
  src: '../../../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2',
  weight: '400 900',
  style: 'normal',
  display: 'swap',
  // Preloaded, unlike the sibling sites: the home h1 is the LCP element and
  // is set in this face. Without the preload the font
  // was only requested once the CSS applied (384 ms, after a 378 ms FCP on
  // the CI runner) and the swap moved everything under the hero — 0.117 CLS
  // on desktop, which is what held the home performance score at the floor.
  preload: true,
  variable: '--font-display',
  fallback: ['ui-sans-serif', 'system-ui', 'Helvetica Neue', 'Arial', 'sans-serif'],
  // A load that misses first paint swaps from a metric-adjusted Arial.
  adjustFontFallback: 'Arial',
})

export const fontBody = localFont({
  src: '../../../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2',
  weight: '400 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-body',
  fallback: ['ui-sans-serif', 'system-ui', 'Segoe UI', 'Arial', 'sans-serif'],
})

export const fontMono = localFont({
  src: [
    {
      path: '../../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2',
      weight: '400',
    },
    {
      path: '../../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
      weight: '500',
    },
    {
      path: '../../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2',
      weight: '600',
    },
  ],
  style: 'normal',
  // `optional`, not `swap`: the mono voice only ever paints small uppercase
  // labels, and a swap there flips a metadata row between one line and two.
  // The sibling site measured 0.135 CLS from exactly that.
  display: 'optional',
  preload: false,
  variable: '--font-mono',
  fallback: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
  // Without this next/font puts a metric-adjusted Arial face ahead of the
  // fallback list, so a load that misses the `optional` window painted every
  // wall label in sans. The fallback for a mono label is a mono font.
  adjustFontFallback: false,
})
