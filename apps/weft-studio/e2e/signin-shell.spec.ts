import { test, expect } from '@playwright/test';
import { installMockApi } from './mock-api';

test.beforeEach(async ({ page }) => {
  await installMockApi(page);
});

test('sign-in leads to the authenticated shell with org switcher, workspace switcher and nav', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Work email').fill('ada@azimara.example.com');
  await page.getByLabel('Password').fill('not-checked-by-the-fixture');
  await page.getByRole('button', { name: 'Sign in' }).click();

  // Shell renders
  await expect(page.getByRole('link', { name: 'WEFT Studio home' })).toBeVisible();
  await expect(page.getByLabel('Organization')).toBeVisible();
  await expect(page.getByLabel('Workspace')).toBeVisible();
  await expect(page.getByText('Demo fixture', { exact: true })).toBeVisible();

  // Nav sections present
  await expect(page.getByRole('navigation', { name: 'Console sections' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Missions', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'WEFT Guard' })).toBeVisible();
});
