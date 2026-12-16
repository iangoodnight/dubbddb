import { expect } from '@playwright/test';

import { test } from '../test.ts';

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
