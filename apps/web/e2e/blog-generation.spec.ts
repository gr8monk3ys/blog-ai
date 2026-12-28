import { test, expect } from '@playwright/test'
import { startFakeApi } from './fake-api'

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

const SECTION = {
  title: 'Introduction',
  subtopics: [
    {
      title: '',
      content: 'Bread is about 14,000 years old [1].\n\nThe oldest loaf we know was flat [2].',
    },
  ],
}

const POST = {
  success: true,
  type: 'blog',
  content: {
    title: 'A short history of bread',
    description: 'What the oldest loaves tell us.',
    date: '2026-01-01',
    image: '',
    tags: ['bread'],
    sections: [SECTION],
    sources: [
      { id: 1, title: 'Test source one', url: 'https://example.com/one' },
      { id: 2, title: 'Test source two', url: 'https://example.com/two' },
    ],
  },
  skipped_stages: [{ stage: 'fact_check', reason: 'The fact check didn’t work this time.' }],
}

for (const [screen, viewport] of Object.entries({
  desktop: { width: 1280, height: 900 },
  phone: { width: 390, height: 844 },
})) {
  test.describe(`Writing a post (${screen})`, () => {
    // With no API URL set, the page's policy blocks the API address the fake answers for.
    test.use({ bypassCSP: true, viewport })

    test('shows each stage while the post is written, then the post and its sources', async ({
      page,
    }, testInfo) => {
      const api = await startFakeApi(page, {
        '/config/llm': {
          default_provider: 'openai',
          available_providers: ['openai'],
          features: { web_research: true, seo_optimization: false, fact_check: true },
        },
      })

      await page.goto('/generate')
      const seo = page.getByRole('switch', { name: 'Enable SEO optimization' })
      await expect(seo).toBeDisabled()
      await expect(page.getByText('Needs Google results, which aren’t set up on this server.')).toBeVisible()

      await page.getByLabel('What would you like to write about?').fill('Bread')
      await page.getByRole('switch', { name: 'Enable web research' }).click()
      await page.getByRole('switch', { name: 'Enable fact checking' }).click()
      await page.getByRole('button', { name: 'Generate Blog Post' }).click()

      const stream = await api.stream()
      expect(stream.request).toMatchObject({
        topic: 'Bread',
        research: true,
        fact_check: true,
        // The API refuses an id that someone else has used, so it can't be the same for every visitor.
        conversation_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      })
      // A second press would write, and bill, a second post.
      await expect(page.getByRole('button', { name: 'Writing…' })).toBeDisabled()
      const progress = page.getByRole('region', { name: 'Progress' })
      const now = progress.getByRole('status')

      stream.send('plan', { stages: ['research', 'outline', 'sections', 'proofread', 'humanize', 'fact_check'] })
      stream.send('stage', { stage: 'research', status: 'started' })
      await expect(now).toHaveText('Searching the web…')

      stream.send('stage', { stage: 'research', status: 'done' })
      stream.send('stage', { stage: 'outline', status: 'started' })
      await expect(now).toHaveText('Planning the outline…')

      stream.send('stage', { stage: 'outline', status: 'done' })
      stream.send('stage', { stage: 'sections', status: 'started', current: 3, total: 7 })
      await expect(now).toHaveText('Writing section 3 of 7…')
      await expect(progress.getByRole('listitem')).toHaveText([
        'Web researchDone',
        'OutlineDone',
        'Sections3 of 7',
        'ProofreadingWaiting',
        'HumanizingWaiting',
        'Fact checkWaiting',
      ])
      await page.screenshot({ path: testInfo.outputPath(`stages-${screen}.png`), fullPage: true })

      stream.send('complete', POST)
      stream.end()
      await expect(progress).toBeHidden()

      // innerText is what the reader sees: a collapsed line break comes back as a space.
      const text = page.getByText('Bread is about 14,000 years old')
      expect(await text.innerText()).toBe(SECTION.subtopics[0]?.content)
      await expect(page.getByRole('link', { name: 'Test source one' })).toHaveAttribute(
        'href',
        'https://example.com/one'
      )
      await expect(page.getByText('This draft went without:')).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath(`draft-${screen}.png`), fullPage: true })

      const width = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(width).toBeLessThanOrEqual(viewport.width)
    })
  })
}

test.describe('A post that fails', () => {
  test.use({ bypassCSP: true })

  test('says what went wrong while writing and keeps the form', async ({ page }) => {
    const api = await startFakeApi(page)
    await page.goto('/generate')
    await page.getByLabel('What would you like to write about?').fill('Bread')
    await page.getByRole('button', { name: 'Generate Blog Post' }).click()

    const stream = await api.stream()
    stream.send('plan', { stages: ['outline', 'sections'] })
    stream.send('error', { status: 502, detail: 'Failed to generate content from AI provider.' })
    stream.end()

    await expect(page.getByRole('alert').filter({ hasText: 'AI provider' })).toBeVisible()
    await expect(page.getByLabel('What would you like to write about?')).toHaveValue('Bread')
  })

  test('a connection that drops halfway says so and leaves the last draft up', async ({ page }) => {
    const api = await startFakeApi(page)
    await page.goto('/generate')
    await page.getByLabel('What would you like to write about?').fill('Bread')
    await page.getByRole('button', { name: 'Generate Blog Post' }).click()

    const first = await api.stream()
    first.send('complete', POST)
    first.end()
    await expect(page.getByRole('heading', { name: POST.content.title })).toBeVisible()

    await page.getByRole('button', { name: 'Generate Blog Post' }).click()
    const second = await api.stream()
    second.send('plan', { stages: ['outline', 'sections'] })
    await expect(page.getByRole('region', { name: 'Progress' })).toBeVisible()
    second.drop()

    await expect(page.getByRole('alert').filter({ hasText: 'connection dropped' })).toBeVisible()
    await expect(page.getByRole('heading', { name: POST.content.title })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Generate Blog Post' })).toBeEnabled()
  })

  test('an API without stages still delivers the post', async ({ page }) => {
    await startFakeApi(page, { '/generate-blog': POST }, { streams: false })
    await page.goto('/generate')
    await page.getByLabel('What would you like to write about?').fill('Bread')
    await page.getByRole('button', { name: 'Generate Blog Post' }).click()

    await expect(page.getByRole('heading', { name: POST.content.title })).toBeVisible()
  })
})
