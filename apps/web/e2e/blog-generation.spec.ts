import { test, expect } from '@playwright/test'

/**
 * E2E smoke tests for generation-related routes.
 */
test.describe('Blog Generation', () => {
  test.beforeEach(async ({ page }) => {
    const response = await page.goto('/tools')
    expect(response?.status()).toBeLessThan(500)
  })

  test('the generator starts with the topic it was linked with', async ({ page }) => {
    await page.goto('/generate?topic=Bread+%26+butter')
    await expect(page.getByLabel('What would you like to write about?')).toHaveValue('Bread & butter')
  })

  test('tools route responds and keeps URL stable', async ({ page }) => {
    await expect(page).toHaveURL(/.*tools.*/)
  })

  test('tools page contains generation or tool directory content', async ({ page }) => {
    await expect(page.locator('body')).toContainText(
      /AI Writing Tools|Blog Post Generator|Generate Blog Post|Tool Directory/i
    )
  })

  test('tool detail route responds', async ({ page }) => {
    const response = await page.goto('/tools/blog-post')

    expect(response?.status()).toBeLessThan(500)
    await expect(page).toHaveURL(/.*tools\/blog-post.*/)
  })
})
