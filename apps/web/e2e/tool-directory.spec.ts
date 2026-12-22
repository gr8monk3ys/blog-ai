import { test, expect } from '@playwright/test'

/**
 * E2E smoke tests for the tool directory page.
 */
test.describe('Tool Directory', () => {
  test.beforeEach(async ({ page }) => {
    const response = await page.goto('/tool-directory')
    expect(response?.status()).toBeLessThan(500)
  })

  test('tool directory renders page heading', async ({ page }) => {
    await expect(page.locator('body')).toContainText(
      /Browse every AI tool in one place/i
    )
  })

  test('tool directory jumps to each category', async ({ page }) => {
    const jumps = page.getByRole('navigation', { name: 'Jump to category' }).getByRole('link')
    expect(await jumps.count()).toBeGreaterThan(3)
    for (const href of await jumps.evaluateAll((links) =>
      links.map((link) => link.getAttribute('href') ?? '')
    )) {
      await expect(page.locator(href)).toHaveCount(1)
    }
  })

  test('tool directory links to every tool and says how many there are', async ({ page }) => {
    const main = page.getByRole('main')
    const links = await main
      .locator('a[href^="/tools/"]:not([href^="/tools/category/"])')
      .evaluateAll((all) => new Set(all.map((link) => link.getAttribute('href'))).size)
    expect(links).toBeGreaterThan(20)
    await expect(main).toContainText(`All ${links} tools`)
  })

  test('tool directory links on to the tool search and the templates', async ({ page }) => {
    const main = page.getByRole('main')
    await expect(main.getByRole('link', { name: 'Search the tools' })).toBeVisible()
    await expect(main.getByRole('link', { name: 'template' })).toBeVisible()
  })

  test('tool directory includes site header and footer', async ({ page }) => {
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(page.getByRole('contentinfo')).toBeVisible()
  })

  test('interactive tools page is public and renders its catalogue', async ({
    page,
  }) => {
    await page.goto('/tools')

    // Staying on the requested path is the assertion that matters: a
    // protected route would have been redirected away by proxy.ts.
    expect(new URL(page.url()).pathname).toBe('/tools')
    await expect(page.locator('body')).toContainText(/AI Writing Tools/i)
    await expect(page.getByRole('contentinfo')).toBeVisible()
  })

  test('tool category page is public and renders its category', async ({
    page,
  }) => {
    await page.goto('/tools/category/seo')

    expect(new URL(page.url()).pathname).toBe('/tools/category/seo')
    await expect(page.locator('body')).toContainText(/SEO Tools/i)
    await expect(
      page.getByRole('link', { name: /Back to directory/i })
    ).toBeVisible()
  })
})
