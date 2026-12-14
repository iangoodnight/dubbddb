import { expect } from '@playwright/test';

import { test } from '../test.ts';

// A page whose only fault is a button with no name, which WCAG 2.2's success
// criterion 4.1.2 (Name, Role, Value) forbids: axe's `button-name` rule.
const brokenPage = `<!doctype html>
<html lang="en">
  <title>Broken on purpose</title>
  <main>
    <h1>Broken on purpose</h1>
    <button type="button"></button>
  </main>
</html>`;

// The page fixture checks every test's page when the test ends, so this test
// is expected to fail. If the check ever stopped finding the violation, the
// test would pass, and Playwright would fail the run.
test.fail('a page that breaks a WCAG rule fails its test', async ({ page }) => {
  await page.setContent(brokenPage);
  await expect(page.getByRole('button')).toBeVisible();
});
