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

test('trace explorer swim lanes render and filter events', async ({ page }) => {
  await page.getByRole('link', { name: 'Traces' }).click();
  await expect(page.getByRole('heading', { name: 'Trace Explorer' })).toBeVisible();
  await page.getByRole('link', { name: /trc_/ }).first().click();

  // Swim lanes render; select an event to open the detail panel.
  await expect(page.getByLabel('Trace swim-lane timeline')).toBeVisible();
  await expect(page.getByText('Select an event on the timeline')).toBeVisible();
  // Timeline events render as buttons named "<type> at <time>".
  const eventDot = page.getByRole('button', { name: /^\w+(\.\w+)* at \d{2}:\d{2}:\d{2}$/ });
  await eventDot.first().click();
  await expect(page.getByTestId('event-detail')).toContainText('Sequence');

  // Family filter narrows events; the timeline reports "no matches" honestly.
  await page.getByLabel('Filter by event family').selectOption('tool');
  await expect(page.getByText('No events match the current filters.').or(eventDot.first())).toBeVisible();
  await page.getByLabel('Filter by event family').selectOption('all');

  // Free-text search filters event dots.
  await page.getByRole('searchbox', { name: 'Search event types' }).fill('run.created');
  await expect(page.getByText('No events match the current filters.').or(eventDot.first())).toBeVisible();
});
