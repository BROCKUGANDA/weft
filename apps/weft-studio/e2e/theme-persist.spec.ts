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

test('theme switch persists across reloads', async ({ page }) => {
  await page.goto('/settings/preferences');
  await expect(page.getByRole('heading', { name: 'Preferences' })).toBeVisible();

  // Default theme is Obsidian Loom.
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'obsidian-loom');

  // Switch to Porcelain Studio.
  await page.getByRole('radio', { name: 'Porcelain Studio' }).click();
  await expect(html).toHaveAttribute('data-theme', 'porcelain-studio');

  // The choice persists in localStorage and survives a reload.
  const stored = await page.evaluate(() => localStorage.getItem('weft.studio.theme'));
  expect(stored).toBe('porcelain-studio');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'porcelain-studio');

  // High contrast theme also applies.
  await page.getByRole('radio', { name: 'Nocturne Contrast' }).click();
  await expect(html).toHaveAttribute('data-theme', 'nocturne-contrast');
});
