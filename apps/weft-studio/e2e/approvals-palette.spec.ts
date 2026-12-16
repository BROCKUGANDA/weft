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

test('approval inbox lists requests and a reviewer decision binds to the fingerprint', async ({ page }) => {
  await page.getByRole('link', { name: 'Approvals', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Approval inbox' })).toBeVisible();
  await expect(page.getByText('Query plant telemetry for the incident window')).toBeVisible();

  await page.getByRole('button', { name: 'Review' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Operation fingerprint');
  await expect(dialog).toContainText('fp_e2e_001');

  await dialog.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Request approved')).toBeVisible();
});

test('command palette opens with Cmd+K and navigates', async ({ page }) => {
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog')).toContainText('Command palette');
  await page.getByRole('option', { name: 'Evaluation Arena' }).click();
  await expect(page.getByRole('heading', { name: 'Evaluation Arena' })).toBeVisible();
});
