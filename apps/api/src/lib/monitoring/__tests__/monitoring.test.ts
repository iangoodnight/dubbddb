import { describe, expect, it } from 'vitest';

import { releaseName, sentryOptions } from '../monitoring.ts';

describe('sentryOptions', () => {
  it('reports nothing without a key', () => {
    expect(sentryOptions({ release: '0.1.0' })).toBeUndefined();
  });

  it('tags reports with the environment and the release', () => {
    expect(
      sentryOptions({
        dsn: 'https://public@o0.ingest.sentry.io/1',
        environment: 'staging',
        release: '0.1.0+abc1234',
      }),
    ).toMatchObject({
      dsn: 'https://public@o0.ingest.sentry.io/1',
      environment: 'staging',
      release: '0.1.0+abc1234',
    });
  });

  it('collects nothing that identifies a reader', () => {
    const settings = sentryOptions({
      dsn: 'https://public@o0.ingest.sentry.io/1',
      release: '0.1.0',
    });
    expect(settings?.dataCollection).toMatchObject({
      cookies: false,
      httpBodies: [],
      httpHeaders: { request: { allow: ['user-agent'] }, response: false },
      stackFrameVariables: false,
      urlQueryParams: false,
      userInfo: false,
    });
    expect(settings).not.toHaveProperty('tracesSampleRate');
  });
});

describe('releaseName', () => {
  it('names the version and the commit', () => {
    expect(releaseName('0.1.0', 'abc1234')).toBe('0.1.0+abc1234');
  });

  it('names the version alone without a commit', () => {
    expect(releaseName('0.1.0', undefined)).toBe('0.1.0');
  });
});
