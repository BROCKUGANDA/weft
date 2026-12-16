import { defineConfig, devices } from '@playwright/test';

/**
 * E2E specs run against the REAL app in REAL api mode: the API base points at a
 * dead port and Playwright route interception fulfills the versioned API paths
 * from fixtures labeled with the X-Weft-Fixture demo header (the console shows
 * the Demo fixture label when it sees it).
 */
export default defineConfig({
  testDir: './e2e',
  // Generous budgets: `next dev` compiles each route on first hit, and
  // parallel workers contend for that compile. The previous 30s test /
  // default navigation timeout failed every spec at `page.goto` while the
  // sign-in page itself had already rendered.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  // Two workers max: the dev server compiles routes on demand and full
  // parallelism starves every test past its navigation timeout on
  // CPU-constrained hosts (observed: 10/10 fail thrashed, 1/1 pass solo).
  workers: 2,
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:3011',
    navigationTimeout: 90_000,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Production server, not `next dev`: on-demand dev compiles made every
    // first navigation to a route stall past the assertion timeouts
    // (observed on Windows: signin passed solo in 2.1m, routed specs timed
    // out on their first heading). One up-front build removes that class.
    command: 'npm run build && npx next start --port 3011',
    url: 'http://127.0.0.1:3011',
    reuseExistingServer: true,
    timeout: 900_000,
    env: {
      // Live mode: fixtures come from Playwright interception, not the app.
      NEXT_PUBLIC_WEFT_API_BASE: 'http://127.0.0.1:4599/api/v1',
      NEXT_PUBLIC_WEFT_DEMO_MODE: 'false',
    },
  },
});
