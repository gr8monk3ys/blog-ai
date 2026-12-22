import localFont from 'next/font/local'

// One voice, self-hosted from the @fontsource package so the build never
// fetches a font: Schibsted Grotesk, a newsroom grotesk drawn for Schibsted's
// papers. It is preloaded because every page's h1 is the LCP element in this
// face. See DESIGN.md → Typography. The package is hoisted to the workspace
// root node_modules by Bun, hence the three `..`; tests/lib/fonts.test.ts
// checks that the file below exists.
export const fontProof = localFont({
  src: '../../../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2',
  weight: '400 900',
  style: 'normal',
  display: 'swap',
  preload: true,
  variable: '--font-proof',
  // The stand-ins are @font-face rules in app/globals.css, scaled to take the
  // same space, so nothing moves when the real font swaps in.
  adjustFontFallback: false,
  fallback: ['Proof Arial', 'Proof Roboto', 'Proof DejaVu', 'ui-sans-serif', 'system-ui', 'sans-serif'],
})
