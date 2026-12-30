import { HttpStatus } from '@dubbddb/contracts';
import { expect } from '@playwright/test';

import { checkAccessibility, test } from '../test.ts';

// The address of Start's server functions, with no function named. Start throws
// an error there, as it does at every address when the router's setup or the
// root document fails. The web server logs it, so a run's output shows it.
const failingPath = '/_serverFn/';

test("a page that the server can't render says so, and links home", async ({
  locale,
  messages,
  page,
}) => {
  const response = await page.goto(failingPath);
  expect(response?.status()).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
  await expect(page).toHaveTitle(messages.errorTitle);
  await expect(page.locator('html')).toHaveAttribute(
    'lang',
    locale === 'en-XA' ? 'en-XA' : 'en',
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    messages.errorTitle,
  );
  await expect(page.getByText(messages.problemUnexpected)).toBeVisible();
  await checkAccessibility(page);
  await page.getByRole('link', { name: messages.notFoundHomeLink }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    messages.siteName,
  );
});

// The page fixture checks the contrast of the dark colors as the test ends.
test("a page that the server can't render is dark in dark mode", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(failingPath);
  await expect(page.locator('html')).toHaveCSS(
    'background-color',
    'rgb(17, 17, 19)',
  );
});
