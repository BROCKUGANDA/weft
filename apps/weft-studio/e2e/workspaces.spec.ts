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

test('workspace list loads, searches and filters', async ({ page }) => {
  await page.getByRole('link', { name: 'Workspaces' }).click();

  await expect(page.getByRole('heading', { name: 'Workspaces' })).toBeVisible();
  // Heading role: the workspace switcher's <option> carries the same text.
  await expect(page.getByRole('heading', { name: 'Incident Response' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Supplier Digest' })).toBeVisible();

  // Search narrows to a single card
  await page.getByRole('searchbox', { name: 'Search' }).fill('supplier');
  await expect(page.getByRole('heading', { name: 'Incident Response' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Supplier Digest' })).toBeVisible();

  // Clearing restores all rows
  await page.getByRole('searchbox', { name: 'Search' }).fill('');
  await expect(page.getByRole('heading', { name: 'Incident Response' })).toBeVisible();

  // Demo fixture labeling is visible (interception header)
  await expect(page.getByText('Demo fixture', { exact: true })).toBeVisible();
});
