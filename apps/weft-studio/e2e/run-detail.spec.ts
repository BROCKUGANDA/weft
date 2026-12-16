import { test, expect } from '@playwright/test';
import { installMockApi } from './mock-api';

test.beforeEach(async ({ page }) => {
  await installMockApi(page);
  await page.goto('/signin');
  await page.getByLabel('Work email').fill('ada@azimara.example.com');
  await page.getByLabel('Password').fill('e2e');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('link', { name: 'WEFT Studio home' })).toBeVisible();
});

test('run detail shows the live event stream and run facts', async ({ page }) => {
  await page.getByRole('link', { name: 'Runs', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Runs' })).toBeVisible();

  await page.getByRole('link', { name: /run_/ }).first().click();

  // The event stream renders sequenced envelopes with type + timestamp.
  await expect(page.getByTestId('event-stream')).toBeVisible();
  await expect(page.getByText('#1', { exact: true })).toBeVisible();
  await expect(page.getByText('run.created')).toBeVisible();
  await expect(page.getByText('agent.started')).toBeVisible();

  // Run facts (cost measured, not invented)
  await expect(page.getByText('Spend vs run budget')).toBeVisible();
  await expect(page.getByText('$0.42')).toBeVisible();
});
