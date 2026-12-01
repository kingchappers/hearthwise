import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

// jsdom has no layout, so the banner's size and fit are measured here, at 360px wide and at each text size the app offers.
test.use({ viewport: { width: 360, height: 740 } });

// The page mounts again once when the stored user first arrives, so a control can be detached for a moment: read its box until it is there.
async function boxOf(locator: Locator) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const box = await locator.boundingBox();
    if (box) return box;
    await locator.page().waitForTimeout(100);
  }
  throw new Error('The control never had a box');
}

for (const size of ['Standard', 'Large', 'Largest'] as const) {
  test(`the banner and its controls fit at 360px at the ${size} text size`, async ({ page }) => {
    await page.goto('/settings');
    await page.locator('label', { hasText: new RegExp(`^${size}$`) }).first().click();
    await page.getByRole('link', { name: 'Today' }).last().click();
    await expect(page.getByTestId('demo-banner')).toBeVisible();
    for (const name of ['Switch to Theo', 'Reset demo']) {
      const box = await boxOf(page.getByRole('button', { name }));
      expect(box.height, `${name} height`).toBeGreaterThanOrEqual(44);
      expect(box.x, `${name} left edge`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${name} right edge`).toBeLessThanOrEqual(360);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
