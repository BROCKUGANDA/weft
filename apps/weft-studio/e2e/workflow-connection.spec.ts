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

test('workflow editor refuses an incompatible connection WITH a reason', async ({ page }) => {
  await page.getByRole('link', { name: 'Workflows' }).click();
  await page.getByRole('link', { name: /Incident triage pipeline/ }).click();

  await expect(page.getByRole('heading', { name: 'Incident triage pipeline' })).toBeVisible();
  await expect(page.getByLabel('Workflow graph canvas')).toBeVisible();

  // The fixture graph has trigger → agent → output. Start a connection from the
  // Report (output) node's out port and drop it on the trigger node's in port.
  const ports = page.locator('[aria-label^="Start connection from Report"]');
  await ports.click();

  await page.locator('[aria-label^="Connect into Manual trigger"]').click();

  // The refusal is LOUD: toast + validation panel entry with the reason string.
  await expect(page.getByText('Connection refused')).toBeVisible();
  await expect(page.getByTestId('connection-rejection')).toContainText(
    /Trigger nodes start workflows/i,
  );
  await expect(page.getByTestId('validation-panel')).toContainText('TRIGGER_INPUT');
});
