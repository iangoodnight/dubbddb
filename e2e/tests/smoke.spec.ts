import { HttpStatus } from '@dubbddb/contracts';
import { test as base, expect } from '@playwright/test';

import peoplePseudo from '../../apps/web/src/features/people/messages/en-XA.json' with { type: 'json' };
import peopleEnglish from '../../apps/web/src/features/people/messages/en.json' with { type: 'json' };
import appPseudo from '../../apps/web/src/messages/en-XA.json' with { type: 'json' };
import appEnglish from '../../apps/web/src/messages/en.json' with { type: 'json' };

// The web app's messages, in English and in the pseudo-locale: those of no one
// feature, and the people feature's.
const english = { ...appEnglish, ...peopleEnglish };
const pseudo = { ...appPseudo, ...peoplePseudo };

/**
The id of Wren Calloway, from the fixtures, which global-setup.ts looks up.
*/
function personId(): string {
  const id = process.env['E2E_PERSON_ID'];
  if (id === undefined) {
    throw new Error('global-setup.ts sets E2E_PERSON_ID.');
  }
  return id;
}

const test = base.extend<{ messages: typeof english }>({
  // The messages in the test's locale, to find text by.
  messages: async ({ locale }, use) => {
    await use(locale === 'en-XA' ? pseudo : english);
  },
  // Fails a test whose page throws or logs an error, as a hydration mismatch
  // or a graph that can't draw would. A page's own error status, such as a
  // 404 that the test expects, is checked by the test instead.
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => {
      errors.push(error.message);
    });
    page.on('console', (message) => {
      const isPageStatus =
        message.location().url === page.url() &&
        message.text().startsWith('Failed to load resource');
      if (!isPageStatus && message.type() === 'error') {
        errors.push(message.text());
      }
    });
    await use(page);
    expect(errors).toStrictEqual([]);
  },
});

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
