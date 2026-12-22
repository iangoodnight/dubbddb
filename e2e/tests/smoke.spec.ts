import { HttpStatus } from '@dubbddb/contracts';
import { expect } from '@playwright/test';

import { checkAccessibility, test } from '../test.ts';

/**
 * The id of Wren Calloway, from the fixtures, which global-setup.ts looks up.
 */
function personId(): string {
  const id = process.env['E2E_PERSON_ID'];
  if (id === undefined) {
    throw new Error('global-setup.ts sets E2E_PERSON_ID.');
  }
  return id;
}

test('the home page names the site', async ({ locale, messages, page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    messages.siteName,
  );
  await expect(page.locator('html')).toHaveAttribute(
    'lang',
    locale === 'en-XA' ? 'en-XA' : 'en',
  );
});

test("a person's page lists their roles and draws the graph", async ({
  messages,
  page,
}) => {
  await page.goto(`/people/${personId()}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Wren Calloway',
  );
  await expect(
    page.getByRole('heading', { level: 2, name: messages.personRoles }),
  ).toBeVisible();
  await expect(
    page.getByRole('columnheader', { name: messages.creditPerson }).first(),
  ).toBeVisible();
  const graph = page.getByRole('img', {
    name: messages.graphLabel.replace('{name}', 'Wren Calloway'),
  });
  await expect(graph.locator('canvas').first()).toBeVisible();
});

test("a name in the tables opens that person's page", async ({ page }) => {
  await page.goto(`/people/${personId()}`);
  const link = page.getByRole('table').first().getByRole('link').first();
  const name = await link.textContent();
  await checkAccessibility(page);
  await link.click();
  await expect(page).not.toHaveURL(`/people/${personId()}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name ?? '');
});

test('an address with no person is a 404', async ({ messages, page }) => {
  const response = await page.goto(
    '/people/01938a2c-0000-7000-8000-000000000000',
  );
  expect(response?.status()).toBe(HttpStatus.NOT_FOUND);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    messages.notFoundTitle,
  );
});

test('a reader gets no cookies', async ({ context, page }) => {
  await page.goto(`/people/${personId()}`);
  // The graph draws once the page has hydrated, after the browser's scripts
  // have settled the page's locale.
  await expect(page.locator('canvas').first()).toBeVisible();
  expect(await context.cookies()).toStrictEqual([]);
});
