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

test('guard page shows the emergency stop with a deliberate typed confirmation', async ({ page }) => {
  await page.getByRole('link', { name: 'WEFT Guard' }).click();

  await expect(page.getByRole('heading', { name: 'WEFT Guard' })).toBeVisible();
  await expect(page.getByTestId('permission-matrix')).toBeVisible();
  await expect(page.getByTestId('emergency-stop')).toBeVisible();

  // Opening the stop dialog demands a typed confirmation and a reason.
  await page.getByTestId('engage-emergency-stop').click();
  await expect(page.getByRole('dialog')).toContainText('Engage the emergency stop');

  const haltButton = page.getByRole('button', { name: 'Halt everything' });
  await expect(haltButton).toBeDisabled();

  await page.getByLabel('Type "HALT" to confirm').fill('halt');
  await page.getByLabel(/Reason/).fill('e2e drill');
  await expect(haltButton).toBeDisabled(); // wrong word

  await page.getByLabel('Type "HALT" to confirm').fill('HALT');
  await page.getByLabel(/Reason/).fill('e2e drill for the emergency stop');
  await expect(haltButton).toBeEnabled();

  await haltButton.click();
  await expect(page.getByText('Emergency stop engaged')).toBeVisible();
});
