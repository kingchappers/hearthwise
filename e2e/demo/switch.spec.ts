import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const TITLE = 'Mara private appointment';
const PLACE = 'Hidden place';
const NOTES = 'Hidden notes';

test.use({ viewport: { width: 390, height: 800 } });

async function openCalendar(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Plan' }).last().click();
  await page.getByRole('link', { name: /calendar/i }).first().click();
}

test('switching person shows the other view and never lets the private event cross', async ({ page }) => {
  // Everything the calendar route answers, tagged with who was asking, so what Theo's client received is checked as well as what it showed.
  // The demo answers inside the page, so Playwright's network log cannot see it: the page's own fetch is wrapped to record the answers.
  await page.addInitScript(() => {
    const w = window as unknown as { __answers: { who: string; body: string }[]; __who: string };
    w.__answers = [];
    w.__who = 'Mara';
    let inner: typeof fetch = window.fetch.bind(window);
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      get: () => async (input: RequestInfo | URL, init?: RequestInit) => {
        const response = await inner(input, init);
        const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (new URL(raw, location.href).pathname === '/api/hh/calendar') w.__answers.push({ who: w.__who, body: await response.clone().text() });
        return response;
      },
      set: value => { inner = value; },
    });
  });

  await page.goto('/');
  await expect(page.getByTestId('demo-banner')).toContainText('You are Mara');
  await openCalendar(page);
  await expect(page.getByText(TITLE).first()).toBeVisible();

  // Sample the page through the switch: no frame may show the title while the banner says Theo.
  await page.evaluate(([title, place, notes]) => {
    const frames: { who: string; secret: boolean }[] = [];
    (window as unknown as { __frames: typeof frames }).__frames = frames;
    setInterval(() => {
      const banner = document.querySelector('[data-testid=demo-banner]')?.textContent ?? '';
      const main = document.querySelector('main')?.innerText ?? '';
      frames.push({ who: banner.includes('You are Theo') ? 'theo' : 'mara', secret: [title, place, notes].some(text => main.includes(text)) });
    }, 4);
  }, [TITLE, PLACE, NOTES]);

  await page.evaluate(() => { (window as unknown as { __who: string }).__who = 'Theo'; });
  await page.getByRole('button', { name: 'Switch to Theo' }).click();
  await expect(page.getByTestId('demo-banner')).toContainText('You are Theo');
  await expect(page.getByRole('button', { name: 'Account: Theo' })).toBeVisible();
  await expect(page.getByText(/busy/i).first()).toBeVisible();
  await expect(page.getByText(TITLE)).toHaveCount(0);
  await expect(page.getByText(PLACE)).toHaveCount(0);

  const answers = await page.evaluate(() => (window as unknown as { __answers: { who: string; body: string }[] }).__answers);
  const theoAnswers = answers.filter(answer => answer.who === 'Theo');
  expect(theoAnswers.length).toBeGreaterThan(0);
  for (const answer of theoAnswers) {
    expect(answer.body).not.toContain(TITLE);
    expect(answer.body).not.toContain(PLACE);
    expect(answer.body).not.toContain(NOTES);
  }

  await page.evaluate(() => { (window as unknown as { __who: string }).__who = 'Mara'; });
  await page.getByRole('button', { name: 'Switch to Mara' }).click();
  await expect(page.getByTestId('demo-banner')).toContainText('You are Mara');
  await expect(page.getByText(TITLE).first()).toBeVisible();

  const frames = await page.evaluate(() => (window as unknown as { __frames: { who: string; secret: boolean }[] }).__frames);
  expect(frames.length).toBeGreaterThan(5);
  expect(frames.filter(frame => frame.who === 'theo' && frame.secret)).toEqual([]);
});

test('the switch works from any page, and the banner is on every page', async ({ page }) => {
  await page.goto('/shopping');
  await expect(page.getByTestId('demo-banner')).toBeVisible();
  await page.getByRole('button', { name: 'Switch to Theo' }).click();
  await expect(page.getByTestId('demo-banner')).toContainText('You are Theo');
  await expect(page.getByText('Milk')).toBeVisible();
  await page.goto('/help');
  await expect(page.getByTestId('demo-banner')).toBeVisible();
});

test('Reset demo rebuilds the seed and drops what the visitor added', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('demo-banner')).toBeVisible();
  const itemId = '00000000-0000-4000-8000-0000000000aa';
  const added = await page.evaluate(async id => {
    const res = await fetch(`/api/hh/items/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mutationId: crypto.randomUUID(), text: 'Rice', textAt: Date.now() }) });
    return res.status;
  }, itemId);
  expect(added).toBe(200);
  const count = () => page.evaluate(async () => ((await (await fetch('/api/hh/items')).json()) as { items: unknown[] }).items.length);
  expect(await count()).toBe(7);
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await expect(page.getByTestId('demo-banner')).toBeVisible();
  expect(await count()).toBe(6);
});

test('opening the demo does not touch IndexedDB or the real localStorage', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __idb: number }).__idb = 0;
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = ((...args: Parameters<IDBFactory['open']>) => { (window as unknown as { __idb: number }).__idb += 1; return open(...args); }) as IDBFactory['open'];
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Account: Mara' })).toBeVisible();
  await page.getByRole('button', { name: 'Switch to Theo' }).click();
  await expect(page.getByTestId('demo-banner')).toContainText('You are Theo');
  expect(await page.evaluate(() => (window as unknown as { __idb: number }).__idb)).toBe(0);
  const real = await page.evaluate(() => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const value = frame.contentWindow?.localStorage.getItem('hearthwise-user') ?? null;
    frame.remove();
    return value;
  });
  expect(real).toBeNull();
});
