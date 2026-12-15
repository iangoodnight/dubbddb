import { captureException, init } from '@sentry/tanstackstart-react';
import { describe, expect, it, vi } from 'vitest';

import { monitorServer, reportServerError } from '../server.ts';

vi.mock('@sentry/tanstackstart-react', () => ({
  captureException: vi.fn(),
  init: vi.fn(),
}));

describe('monitorServer', () => {
  it('starts Sentry with a key', () => {
    monitorServer({
      dsn: 'https://public@o0.ingest.sentry.io/2',
      environment: 'staging',
    });
    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({ environment: 'staging' }),
    );
  });

  it('starts nothing without one', () => {
    monitorServer({});
    expect(init).not.toHaveBeenCalled();
  });
});

describe('reportServerError', () => {
  it('reports the error', () => {
    const error = new Error('Escaped the handler.');
    reportServerError(error);
    expect(captureException).toHaveBeenCalledWith(error);
  });
});
