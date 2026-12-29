import { HttpStatus } from '@dubbddb/contracts';
import { inOrder } from '@dubbddb/db';
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';

import { test } from '../test.ts';

/** Text from the error that React logs once the error page has caught it. */
const caughtError = 'Rate limit exceeded';

/** How many bytes the last group of an IPv6 address holds. */
const groupBytes = 2;

/** The API's address, which global-setup.ts sets. */
function apiUrl(): string {
  const url = process.env['E2E_API_URL'];
  if (url === undefined) {
    throw new Error('global-setup.ts sets E2E_API_URL.');
  }
  return url;
}

/**
 * Makes `page` a reader of its own, with an address from the block that RFC 3849
 * keeps for documentation, and uses up what the API's rate limit allows it, so
 * that the API refuses its next request. The requests ask for an id that the
 * catalog could never issue, which the API answers without asking either
 * database.
 */
async function useUpRateLimit(page: Page): Promise<void> {
  // The header in which global-setup.ts has both apps look for the address.
  await page.context().setExtraHTTPHeaders({
    'fly-client-ip': `2001:db8::${randomBytes(groupBytes).toString('hex')}`,
  });
  const url = `${apiUrl()}/v1/people/none`;
  const first = await page.request.get(url);
  const remaining = Number(first.headers()['x-ratelimit-remaining']);
  // One at a time, since an API that falls behind sheds requests, which don't
  // count against the limit.
  await inOrder(Array.from({ length: remaining }), async () => {
    await page.request.get(url);
  });
  const refused = await page.request.get(url);
  expect(refused.status()).toBe(HttpStatus.TOO_MANY_REQUESTS);
}

test.use({ expectedErrors: [caughtError] });

test('a page that the rate limit stops still says so once it hydrates', async ({
  messages,
  page,
}) => {
  await useUpRateLimit(page);
  const hydrated = page.waitForEvent('console', (message) =>
    message.text().includes(caughtError),
  );
  // The API refuses the reader before it looks for the person.
  const response = await page.goto(
    '/people/01938a2c-0000-7000-8000-000000000000',
  );
  expect(await response?.text()).toContain(messages.problemRateLimited);
  await hydrated;
  await expect(page.getByText(messages.problemRateLimited)).toBeVisible();
});
