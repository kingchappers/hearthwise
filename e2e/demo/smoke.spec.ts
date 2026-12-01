import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Every request must stay on the demo's own origin, and the Content-Security-Policy that the build wrote must allow the page to run.
async function watch(page: Page) {
  const outside: string[] = [];
  const errors: string[] = [];
  page.on('request', request => {
    if (!request.url().startsWith('http://localhost:5198')) outside.push(request.url());
  });
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', event => (window as unknown as { __csp: string[] }).__csp.push(`${event.violatedDirective} ${event.blockedURI}`));
  });
  return { outside, errors };
}

test('the built demo starts as Mara with the seeded household, and nothing leaves the page', async ({ page }) => {
  const seen = await watch(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Account: Mara' })).toBeVisible();
  await expect(page.getByText('Put the bins out')).toBeVisible();
  expect(seen.outside).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
  expect(seen.errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-demo-build'))).toBe('hearthwise-demo-build');
});

test('a deep link opens the page it names, through the redirect rule', async ({ page }) => {
  await watch(page);
  await page.goto('/shopping');
  await expect(page.getByText('Milk')).toBeVisible();
});

test('a reload rebuilds the seed and keeps nothing', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Put the bins out')).toBeVisible();
  expect(await page.evaluate(() => document.cookie)).toBe('');
  await page.reload();
  await expect(page.getByText('Put the bins out')).toBeVisible();
});
