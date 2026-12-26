import { defineConfig, devices } from '@playwright/test'

/**
 * The Stripe test-mode purchase test (scripts/purchase-test.sh). The script
 * starts the web app, the API, a throwaway Postgres and `stripe listen`, then
 * runs this config against them; it starts no server of its own.
 */
export default defineConfig({
  testDir: './e2e/purchase',
  globalSetup: './e2e/purchase/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // Sign-up to refund is one journey, and next dev compiles each page on first visit.
  timeout: 4 * 60 * 1000,
  expect: { timeout: 30 * 1000 },
  outputDir: 'test-results/purchase',
  reporter: [['./e2e/purchase/reporter.ts']],
  use: {
    baseURL: process.env.PURCHASE_BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    navigationTimeout: 120 * 1000,
    ...devices['Desktop Chrome'],
  },
})
