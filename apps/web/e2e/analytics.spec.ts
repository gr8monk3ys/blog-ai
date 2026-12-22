import { test, expect } from '@playwright/test'

/**
 * E2E smoke tests for analytics route.
 */
test.describe('Analytics Dashboard', () => {
  test('analytics route responds', async ({ page }) => {
    const response = await page.goto('/analytics')

    expect(response?.status()).toBeLessThan(500)
    await expect(page).toHaveURL(/.*analytics.*/)
  })

  test('analytics page includes dashboard content', async ({ page }) => {
    await page.goto('/analytics')
    await expect(page.getByRole('heading', { level: 1, name: 'Analytics' })).toBeVisible()
    await expect(page.getByRole('main')).toContainText(/Drafts made/)
  })
})
