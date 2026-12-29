import { describe, expect, it, vi } from 'vitest';

import type { monitorServer } from '../../lib/monitoring/server.ts';
import { reportServerError } from '../../lib/monitoring/server.ts';
import server from '../server.ts';

vi.mock(import('../../lib/monitoring/server.ts'), () => ({
  monitorServer: vi.fn<typeof monitorServer>(),
  reportServerError: vi.fn<typeof reportServerError>(),
}));

// Start's own handler renders each page here. It finds the app's router through
// Start's Vite plugin, which the unit tests leave out, so every page fails.
describe('the server entry', () => {
  it("reports Start's error once, and throws it on", async () => {
    const page = server.fetch(new Request('https://dubbddb.com/'));
    await expect(page).rejects.toThrow('#tanstack-router-entry');
    const [reported] = vi.mocked(reportServerError).mock.lastCall ?? [];
    await expect(page).rejects.toBe(reported);
    expect(reportServerError).toHaveBeenCalledExactlyOnceWith(reported);
  });

  it('reports nothing for a reader who has left', async () => {
    const page = server.fetch(
      new Request('https://dubbddb.com/', { signal: AbortSignal.abort() }),
    );
    await expect(page).rejects.toThrow('aborted');
    expect(reportServerError).not.toHaveBeenCalled();
  });
});
