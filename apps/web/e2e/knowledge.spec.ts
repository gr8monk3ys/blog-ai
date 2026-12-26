import { test, expect } from '@playwright/test'

// The E2E environment leaves NEXT_PUBLIC_ENABLE_KNOWLEDGE_BASE unset, as
// production does, so the page is off. What it shows when on is checked in
// tests/app/knowledge-page.test.tsx.
test.describe('Knowledge Base while the feature is off', () => {
  test('/knowledge is not found by URL, like its hidden nav link', async ({ page }) => {
    // loading.tsx streams the page, so the status is already 200 when the page
    // calls notFound(); what the visitor sees is the not-found page.
    await page.goto('/knowledge')
    await expect(page.getByRole('heading', { name: /page not found/i })).toBeVisible()
    await expect(page.getByText(/click to upload/i)).toHaveCount(0)
  })

  test('hides the Knowledge Base nav link when the feature flag is off', async ({
    page,
  }) => {
    // The Knowledge Base backend ships flagged off (ENABLE_KNOWLEDGE_BASE=false),
    // so the nav link is gated behind NEXT_PUBLIC_ENABLE_KNOWLEDGE_BASE, which is
    // unset in the E2E environment. The header should not advertise the route.
    await page.goto('/')
    await expect(
      page.getByRole('link', { name: /knowledge base/i })
    ).toHaveCount(0)
  })
})

test.describe('Blog generator KB toggle', () => {
  // The "Use Knowledge Base" toggle lives in the content-generator advanced
  // options, which only render on the auth-gated /generate and tool-detail
  // pages. In the unauthenticated E2E environment (no Clerk) /tools redirects
  // to /sign-in, so this assertion is unreachable as written. Re-enable once
  // E2E runs with an authenticated session (tracked in docs/SCHEMA_AUDIT.md).
  test.fixme('should show Use Knowledge Base toggle in advanced options', async ({
    page,
  }) => {
    await page.goto('/tools')
    // The toggle should be present in the form
    await expect(page.getByText(/use knowledge base/i)).toBeVisible()
  })
})
