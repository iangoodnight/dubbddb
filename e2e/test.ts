import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { test as base, expect } from '@playwright/test';

import peoplePseudo from '../apps/web/src/features/people/messages/en-XA.json' with { type: 'json' };
import peopleEnglish from '../apps/web/src/features/people/messages/en.json' with { type: 'json' };
import privacyPseudo from '../apps/web/src/features/privacy/messages/en-XA.json' with { type: 'json' };
import privacyEnglish from '../apps/web/src/features/privacy/messages/en.json' with { type: 'json' };
import appPseudo from '../apps/web/src/messages/en-XA.json' with { type: 'json' };
import appEnglish from '../apps/web/src/messages/en.json' with { type: 'json' };

// The web app's messages, in English and in the pseudo-locale: those of no one
// feature, and each feature's.
const english = { ...appEnglish, ...peopleEnglish, ...privacyEnglish };
const pseudo = { ...appPseudo, ...peoplePseudo, ...privacyPseudo };

/**
 * The rules the check runs, by axe's tags: WCAG 2.0, 2.1, and 2.2 at levels A
 * and AA, and axe's best practices, which look at the page as a whole, such as
 * one main landmark, all content inside landmarks, and headings in order. No
 * axe rule checks one of WCAG 2.2's new level A criteria, so axe has no
 * `wcag22a` tag.
 */
const tags = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
  'best-practice',
];

/**
 * Checks the page as it stands with axe, against WCAG 2.2 at levels A and AA
 * and axe's best practices, and fails the test on any violation, naming each
 * rule broken, what it asks for, and the elements that break it. The page
 * fixture runs it when each test ends; a test that moves through several pages
 * also runs it on each one it leaves.
 */
export async function checkAccessibility(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(tags)
    .analyze();
  const found = violations.map(({ help, id, nodes }) => {
    const elements = nodes.map(({ target }) => target.join(' '));
    return `${id} (${help}): ${elements.join(', ')}`;
  });
  expect(found, 'axe found accessibility violations').toStrictEqual([]);
}

/**
 * Playwright's test, with the web app's messages in the test's locale, and a
 * page that fails the test if it throws or logs an error that the test doesn't
 * expect, or if axe finds an accessibility violation on it when the test ends.
 */
export const test = base.extend<{
  expectedErrors: readonly string[];
  messages: typeof english;
}>({
  // Text from each error that the test expects its page to throw or log, in
  // order: none, unless the test sets it with `test.use`.
  expectedErrors: [[], { option: true }],
  // The messages in the test's locale, to find text by.
  messages: async ({ locale }, use) => {
    await use(locale === 'en-XA' ? pseudo : english);
  },
  // Fails a test whose page throws or logs an error that it doesn't expect, as
  // a hydration mismatch or a graph that can't draw would, or doesn't log one
  // that it does. A page's own error status, such as a 404 that the test
  // expects, is checked by the test instead. Then checks the page as the test
  // left it for accessibility.
  page: async ({ expectedErrors, page }, use) => {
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
    expect(errors).toStrictEqual(
      expectedErrors.map((text) => expect.stringContaining(text)),
    );
    await checkAccessibility(page);
  },
});
