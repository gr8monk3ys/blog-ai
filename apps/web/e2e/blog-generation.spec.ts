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

test.describe('Finished draft', () => {
  // With no API URL set, the page's policy blocks the API address this test answers for.
  test.use({ bypassCSP: true })

  test('a finished draft keeps its paragraphs apart', async ({ page }) => {
    const content = 'First paragraph of the draft.\n\nSecond paragraph of the draft.'
    await page.route('http://localhost:8000/**', (route) =>
      route.fulfill({
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
        json: route.request().url().endsWith('/generate-blog')
          ? {
              success: true,
              type: 'blog',
              content: {
                title: 'A test draft',
                description: '',
                date: '2026-01-01',
                image: '',
                tags: [],
                sections: [{ title: 'Introduction', subtopics: [{ title: '', content }] }],
              },
            }
          : { has_quota: true },
      })
    )

    await page.goto('/generate')
    await page.getByLabel('What would you like to write about?').fill('A test draft')
    await page.getByRole('button', { name: 'Generate Blog Post' }).click()

    // innerText is what the reader sees: a collapsed line break comes back as a space.
    const text = page.getByText('First paragraph of the draft.')
    await expect(text).toBeVisible()
    expect(await text.innerText()).toBe(content)
  })
})
