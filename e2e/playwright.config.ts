import { defineConfig } from '@playwright/test';

// global-setup.ts starts the web app and sets its address. The test workers
// start after it and read this file again, so they see the address.
const webUrl = process.env['E2E_WEB_URL'];

export default defineConfig({
  forbidOnly: true,
  fullyParallel: true,
  globalSetup: './global-setup.ts',
  // Each test runs in English, and again in the pseudo-locale (ADR 0006),
  // which Chrome asks for in Accept-Language and navigator.language.
  projects: [
    { name: 'en', use: { locale: 'en-US' } },
    { name: 'en-XA', use: { locale: 'en-XA' } },
  ],
  reporter: process.env['CI'] === undefined ? 'list' : [['github'], ['list']],
  testDir: './tests',
  use: {
    ...(webUrl !== undefined && { baseURL: webUrl }),
    // The installed Google Chrome, as on GitHub's Ubuntu runners, so no
    // browser download is needed.
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
});
