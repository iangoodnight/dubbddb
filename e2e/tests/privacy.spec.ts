import { expect } from '@playwright/test';

import { checkAccessibility, test } from '../test.ts';

test('the privacy policy says what it is, and where to write', async ({
  messages,
  page,
}) => {
  await page.goto('/privacy');
  await expect(page).toHaveTitle(messages.privacyPageTitle);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    messages.privacyTitle,
  );
  await expect(
    page.getByRole('link', { name: 'privacy@dubbddb.com' }).first(),
  ).toHaveAttribute('href', 'mailto:privacy@dubbddb.com');
});

test("every page's footer links to the privacy policy", async ({
  messages,
  page,
}) => {
  await page.goto('/');
  await checkAccessibility(page);
  await page
    .getByRole('contentinfo')
    .getByRole('link', { name: messages.footerPrivacy })
    .click();
  await expect(page).toHaveURL('/privacy');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    messages.privacyTitle,
  );
});
