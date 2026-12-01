import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 800 } });

test('the controls that need a real account show a note, and nothing errors', async ({ page }) => {
  const errors: string[] = [];
  const outside: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (!request.url().startsWith('http://localhost:5198')) outside.push(request.url()); });

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
  await expect(page.getByRole('note').filter({ hasText: 'Notifications need a real account.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Remove .* from household/ })).toHaveCount(0);
  await expect(page.getByLabel(/Tell .* when I save a change/)).toHaveCount(0);

  await page.getByRole('link', { name: 'Plan' }).last().click();
  await page.getByRole('link', { name: /calendar/i }).first().click();
  await page.getByRole('button', { name: /calendars/i }).first().click();
  await expect(page.getByRole('note').filter({ hasText: 'Calendar links need a real account.' })).toBeVisible();

  await page.goto('/help#install');
  await expect(page.getByText(/cannot be installed/)).toBeVisible();

  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('the account button opens no menu, so there is nothing that signs out', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Account: Mara' }).click();
  await expect(page.getByText('Logout')).toHaveCount(0);
});
