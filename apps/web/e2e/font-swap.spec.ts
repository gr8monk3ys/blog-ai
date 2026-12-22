import { test, expect } from '@playwright/test'

/**
 * The page is set in a stand-in until Schibsted Grotesk arrives. The stand-ins
 * in app/globals.css take the same space, so a slow font must not
 * throw the page around. This holds the font back for a second and adds up the
 * shifts. A single line can still wrap differently, so the limit is the 0.1
 * budget the Lighthouse check uses, not zero.
 */
const WIDTHS = [
  { name: 'phone', width: 412, height: 823 },
  { name: 'desktop', width: 1350, height: 940 },
]

for (const viewport of WIDTHS) {
  test(`a slow font does not move the page (${viewport.name})`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.route(/\.woff2/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      await route.continue()
    })
    await page.addInitScript(() => {
      let total = 0
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if ('value' in entry && typeof entry.value === 'number') total += entry.value
        }
        document.documentElement.dataset.shift = String(total)
      }).observe({ type: 'layout-shift', buffered: true })
    })

    for (const path of ['/', '/pricing', '/tools']) {
      await page.goto(path)
      await page.evaluate(() => document.fonts.ready)
      expect(
        await page.evaluate(() => [...document.fonts].some((f) => f.family.includes('fontProof') && f.status === 'loaded')),
        `${path} loaded the real font`
      ).toBe(true)
      await page.waitForTimeout(300)
      const shift = await page.evaluate(() => Number(document.documentElement.dataset.shift ?? 0))
      expect(shift, `${path} layout shift`).toBeLessThan(0.1)
    }
  })
}
