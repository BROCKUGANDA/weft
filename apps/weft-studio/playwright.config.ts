import { defineConfig, devices } from '@playwright/test';

/**
 * E2E specs run against the REAL app in REAL api mode: the API base points at a
 * dead port and Playwright route interception fulfills the versioned API paths
 * from fixtures labeled with the X-Weft-Fixture demo header (the console shows
 * the Demo fixture label when it sees it).
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:3011',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx next dev --port 3011',
    url: 'http://127.0.0.1:3011',
    reuseExistingServer: true,
    timeout: 120_000,
    env: {
      // Live mode: fixtures come from Playwright interception, not the app.
      NEXT_PUBLIC_WEFT_API_BASE: 'http://127.0.0.1:4599/api/v1',
      NEXT_PUBLIC_WEFT_DEMO_MODE: 'false',
    },
  },
});
