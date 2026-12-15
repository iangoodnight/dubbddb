import { describe, expect, it } from 'vitest';

import { parseEnvironment } from '../environment.ts';

describe('parseEnvironment', () => {
  it("reads the API's address", () => {
    expect(
      parseEnvironment({ VITE_API_URL: 'https://api.dubbddb.example' }),
    ).toStrictEqual({
      apiUrl: 'https://api.dubbddb.example',
      monitoring: {
        dsn: undefined,
        environment: undefined,
        release: undefined,
      },
    });
  });

  it("reads Sentry's settings set to nothing as unset", () => {
    expect(
      parseEnvironment({
        VITE_API_URL: 'https://api.dubbddb.example',
        VITE_SENTRY_DSN: '',
        VITE_SENTRY_ENVIRONMENT: '',
        VITE_SENTRY_RELEASE: '',
      }).monitoring,
    ).toStrictEqual({
      dsn: undefined,
      environment: undefined,
      release: undefined,
    });
  });

  it("reads Sentry's key, environment, and release", () => {
    expect(
      parseEnvironment({
        VITE_API_URL: 'https://api.dubbddb.example',
        VITE_SENTRY_DSN: 'https://public@o0.ingest.sentry.io/2',
        VITE_SENTRY_ENVIRONMENT: 'staging',
        VITE_SENTRY_RELEASE: '0.1.0+abc1234',
      }).monitoring,
    ).toStrictEqual({
      dsn: 'https://public@o0.ingest.sentry.io/2',
      environment: 'staging',
      release: '0.1.0+abc1234',
    });
  });

  it('accepts the settings in .env.example', () => {
    expect(() =>
      parseEnvironment({ VITE_API_URL: 'http://127.0.0.1:3000' }),
    ).not.toThrow();
  });

  it('names the variable that is missing', () => {
    expect(() => parseEnvironment({})).toThrow('VITE_API_URL');
  });

  it('accepts only an http or https address', () => {
    expect(() =>
      parseEnvironment({ VITE_API_URL: 'ftp://api.dubbddb.example' }),
    ).toThrow('VITE_API_URL');
  });
});
