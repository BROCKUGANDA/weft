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

test('agent editor validates a config and reports per-field errors', async ({ page }) => {
  await page.getByRole('link', { name: 'Agents', exact: true }).click();
  await page.getByRole('link', { name: /Signal triage analyst/ }).click();

  await expect(page.getByRole('heading', { name: 'Signal triage analyst' })).toBeVisible();

  // Break the config: system instructions below the 10-character minimum.
  await page.getByLabel('System instructions').fill('short');
  await page.getByRole('button', { name: 'Validate' }).click();

  // The platform schema message surfaces on the field (never a silent failure).
  await expect(page.getByText(/Agent needs meaningful system instructions/i)).toBeVisible();
  await expect(page.getByText('The mission spec is not valid yet').or(page.getByText('Config has validation errors'))).toBeVisible();

  // Fix it and validation succeeds via the API.
  await page.getByLabel('System instructions').fill('Triage incident signals and cite every claim used in the report.');
  await page.getByRole('button', { name: 'Validate' }).click();
  await expect(page.getByText('Configuration is valid')).toBeVisible();
});
