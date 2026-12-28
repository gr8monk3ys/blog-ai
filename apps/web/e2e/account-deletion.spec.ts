import { expect, test } from '@playwright/test'

// The E2E server runs without Clerk, so /settings/account renders for the
// local dev user and /api/account answers 404. Each test answers the delete
// itself, so nothing here deletes a real account.
const SHOTS = process.env.ACCOUNT_SHOTS_DIR

test.describe('Deleting an account', () => {
  test('asks for DELETE before the button works, then confirms it is gone', async ({ page }) => {
    let deleteCalls = 0
    await page.route('**/api/account', async (route) => {
      deleteCalls += 1
      await route.fulfill({ status: 200, json: { deleted: true } })
    })

    await page.goto('/settings/account')
    await expect(page.getByRole('heading', { name: 'Delete your account' })).toBeVisible()
    const button = page.getByRole('button', { name: 'Delete my account' })
    await expect(button).toBeDisabled()
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-account-page.png`, fullPage: true })

    await page.getByLabel('Type DELETE to confirm').fill('DELETE')
    await expect(button).toBeEnabled()
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-confirmed.png`, fullPage: true })

    await button.click()
    await expect(page.getByRole('heading', { name: 'Your account is deleted' })).toBeVisible()
    expect(deleteCalls).toBe(1)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/3-deleted.png`, fullPage: true })
  })

  test('says nothing was removed when the delete fails', async ({ page }) => {
    await page.route('**/api/account', (route) =>
      route.fulfill({
        status: 502,
        json: { error: 'Your account was not deleted, and nothing was removed. Please try again.' },
      })
    )

    await page.goto('/settings/account')
    await page.getByLabel('Type DELETE to confirm').fill('DELETE')
    await page.getByRole('button', { name: 'Delete my account' }).click()

    await expect(page.getByRole('alert').filter({ hasText: 'nothing was removed' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Delete my account' })).toBeEnabled()
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/4-failed.png`, fullPage: true })
  })

  test('the privacy policy points to the account page', async ({ page }) => {
    await page.goto('/privacy')
    await page.getByRole('link', { name: 'your account page' }).click()
    await expect(page).toHaveURL(/\/settings\/account$/)
  })
})
