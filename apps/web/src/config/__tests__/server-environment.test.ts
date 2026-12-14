import { describe, expect, it, vi } from 'vitest';

import {
  parseServerEnvironment,
  readServerEnvironment,
} from '../server-environment.ts';

// As long as `openssl rand -base64 32` prints.
const forwardingSecret = 'k7Vq0mXr2b9wE4tY6uI8oP1aS3dF5gH7jK9lZ2xC4v0=';

describe('parseServerEnvironment', () => {
  it('leaves everything unset for the local stack', () => {
    expect(parseServerEnvironment({})).toStrictEqual({
      clientAddressHeader: undefined,
      forwardingSecret: undefined,
      noindex: false,
    });
  });

  it("reads the proxy's header, in lowercase, and the secret", () => {
    expect(
      parseServerEnvironment({
        CLIENT_ADDRESS_HEADER: 'Fly-Client-IP',
        READER_FORWARDING_SECRET: forwardingSecret,
      }),
    ).toStrictEqual({
      clientAddressHeader: 'fly-client-ip',
      forwardingSecret,
      noindex: false,
    });
  });

  it('reads whether to ask search engines not to index', () => {
    expect(parseServerEnvironment({ NOINDEX: 'true' }).noindex).toBe(true);
  });

  it('refuses a secret shorter than 32 random bytes', () => {
    expect(() =>
      parseServerEnvironment({
        READER_FORWARDING_SECRET: forwardingSecret.slice(1),
      }),
    ).toThrow('READER_FORWARDING_SECRET');
  });
});

describe('readServerEnvironment', () => {
  it("reads the process's environment", () => {
    vi.stubEnv('CLIENT_ADDRESS_HEADER', 'fly-client-ip');
    vi.stubEnv('READER_FORWARDING_SECRET', forwardingSecret);
    expect(readServerEnvironment()).toStrictEqual({
      clientAddressHeader: 'fly-client-ip',
      forwardingSecret,
      noindex: false,
    });
  });
});
