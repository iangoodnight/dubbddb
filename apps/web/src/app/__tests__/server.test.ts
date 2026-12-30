import { HttpStatus } from '@dubbddb/contracts';
import { takeConsoleCalls } from '@dubbddb/testing/console';
import { describe, expect, it, vi } from 'vitest';

import type { monitorServer } from '../../lib/monitoring/server.ts';
import { reportServerError } from '../../lib/monitoring/server.ts';
import { serverErrorPage } from '../server-error-page.ts';
import server from '../server.ts';

vi.mock(import('../../lib/monitoring/server.ts'), () => ({
  monitorServer: vi.fn<typeof monitorServer>(),
  reportServerError: vi.fn<typeof reportServerError>(),
}));

/** The error that the last request reported. */
function reportedError(): unknown {
  return vi.mocked(reportServerError).mock.lastCall?.[0];
}

// Start's own handler renders each page here. It finds the app's router through
// Start's Vite plugin, which the unit tests leave out, so every page fails.
describe('the server entry', () => {
  it("answers with the error page in the reader's locale", async () => {
    vi.stubEnv('DEV', false);
    const response = await server.fetch(
      new Request('https://dubbddb.com/', {
        headers: { 'accept-language': 'en' },
      }),
    );
    expect(response.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    await expect(response.text()).resolves.toBe(
      await serverErrorPage('en').text(),
    );
    expect(takeConsoleCalls('error')).toHaveLength(1);
  });

  it("reports Start's error once, and logs it", async () => {
    vi.stubEnv('DEV', false);
    await server.fetch(new Request('https://dubbddb.com/'));
    expect(reportServerError).toHaveBeenCalledTimes(1);
    expect(reportedError()).toHaveProperty(
      'message',
      expect.stringContaining('#tanstack-router-entry'),
    );
    expect(takeConsoleCalls('error')).toStrictEqual([[reportedError()]]);
  });

  it("reports Start's error once in development, and throws it on", async () => {
    vi.stubEnv('DEV', true);
    const page = server.fetch(new Request('https://dubbddb.com/'));
    await expect(page).rejects.toThrow('#tanstack-router-entry');
    await expect(page).rejects.toBe(reportedError());
    expect(reportServerError).toHaveBeenCalledTimes(1);
  });

  it('gives a reader who has left no page, and reports nothing', async () => {
    vi.stubEnv('DEV', false);
    const page = server.fetch(
      new Request('https://dubbddb.com/', { signal: AbortSignal.abort() }),
    );
    await expect(page).rejects.toThrow('aborted');
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('asks search engines not to index the error page where NOINDEX is set', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('NOINDEX', 'true');
    vi.resetModules();
    const { default: staging } = await import('../server.ts');
    const response = await staging.fetch(
      new Request('https://staging.dubbddb.com/'),
    );
    expect(response.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(response.headers.get('x-robots-tag')).toBe('noindex');
    expect(takeConsoleCalls('error')).toHaveLength(1);
  });
});
