import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

import { test } from '../test.ts';

/**
 * Where the background of `page` starts and ends in the window, which the theme
 * paints, and the page's height, which says whether it scrolls.
 */
async function measure(page: Page) {
  const background = await page.locator('.radix-themes').boundingBox();
  const height = await page
    .locator('html')
    .evaluate(({ scrollHeight }) => scrollHeight);
  return { background, height };
}

test('a short page fills the window, and no more', async ({
  page,
  viewport,
}) => {
  await page.goto('/');
  expect(await measure(page)).toStrictEqual({
    background: { ...viewport, x: 0, y: 0 },
    height: viewport?.height,
  });
});

test.describe('in dark mode', () => {
  test.use({ colorScheme: 'dark' });

  test('a short page fills the window, and what is around it is dark', async ({
    page,
    viewport,
  }) => {
    await page.goto('/');
    expect(await measure(page)).toStrictEqual({
      background: { ...viewport, x: 0, y: 0 },
      height: viewport?.height,
    });
    // The browser draws its scrollbars in the document's color scheme, and
    // paints what shows past the page's ends in the document's background.
    const html = page.locator('html');
    const color = await page
      .locator('.radix-themes')
      .evaluate((theme) => getComputedStyle(theme).backgroundColor);
    await expect(html).toHaveCSS('color-scheme', 'dark');
    await expect(html).toHaveCSS('background-color', color);
  });
});
