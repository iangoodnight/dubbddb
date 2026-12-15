import { describe, expect, it } from 'vitest';

import { sentryOptions } from '../options.ts';

describe('sentryOptions', () => {
  it('reports nothing without a key', () => {
    expect(sentryOptions({ release: '0.1.0' })).toBeUndefined();
  });

  it('tags reports with the environment and the release', () => {
    expect(
      sentryOptions({
        dsn: 'https://public@o0.ingest.sentry.io/2',
        environment: 'production',
        release: '0.1.1+abc1234',
      }),
    ).toMatchObject({
      dsn: 'https://public@o0.ingest.sentry.io/2',
      environment: 'production',
      release: '0.1.1+abc1234',
    });
  });

  it('collects nothing that identifies a reader, and no traces', () => {
    const options = sentryOptions({
      dsn: 'https://public@o0.ingest.sentry.io/2',
    });
    expect(options?.dataCollection).toMatchObject({
      cookies: false,
      httpBodies: [],
      httpHeaders: { request: { allow: ['user-agent'] }, response: false },
      stackFrameVariables: false,
      urlQueryParams: false,
      userInfo: false,
    });
    expect(options).not.toHaveProperty('tracesSampleRate');
  });
});
