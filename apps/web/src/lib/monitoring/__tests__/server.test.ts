import {
  captureException,
  getDefaultIntegrations,
  httpIntegration,
  init,
} from '@sentry/tanstackstart-react';
import { describe, expect, it, vi } from 'vitest';

import {
  monitorServer,
  reportServerError,
  serverIntegrations,
} from '../server.ts';

// Sentry neither starts nor reports, but its integrations are its own, so a
// test sees the defaults the server's SDK starts with.
vi.mock(import('@sentry/tanstackstart-react'), async (importOriginal) => {
  const sentry = await importOriginal();
  return {
    ...sentry,
    captureException: vi.fn<typeof captureException>(),
    httpIntegration: vi.fn<typeof httpIntegration>(sentry.httpIntegration),
    init: vi.fn<typeof init>(),
  };
});

describe('monitorServer', () => {
  it('starts Sentry with a key', () => {
    monitorServer({
      dsn: 'https://public@o0.ingest.sentry.io/2',
      environment: 'staging',
    });
    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({
        environment: 'staging',
        integrations: serverIntegrations,
      }),
    );
  });

  it('starts nothing without one', () => {
    monitorServer({});
    expect(init).not.toHaveBeenCalled();
  });
});

describe('serverIntegrations', () => {
  it("leaves out the process's session", () => {
    const names = serverIntegrations(getDefaultIntegrations({})).map(
      ({ name }) => name,
    );
    expect(names).not.toContain('ProcessSession');
    expect(names.filter((name) => name === 'Http')).toHaveLength(1);
  });

  it('counts no request as a session', () => {
    serverIntegrations(getDefaultIntegrations({}));
    expect(httpIntegration).toHaveBeenCalledExactlyOnceWith({
      sessions: false,
    });
  });
});

describe('reportServerError', () => {
  it('reports the error', () => {
    const error = new Error('Escaped the handler.');
    reportServerError(error);
    expect(captureException).toHaveBeenCalledWith(error);
  });
});
