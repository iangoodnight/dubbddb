import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';

import { parseEnvironment } from '../environment.ts';

const required = {
  DATABASE_URL: 'postgresql://dubbddb:secret@localhost:5433/dubbddb',
  NEO4J_PASSWORD: 'secret-password',
  NEO4J_URI: 'bolt://localhost:7687',
  NEO4J_USERNAME: 'neo4j',
};

// As long as `openssl rand -base64 32` prints.
const forwardingSecret = 'k7Vq0mXr2b9wE4tY6uI8oP1aS3dF5gH7jK9lZ2xC4v0=';

describe('parseEnvironment', () => {
  it('accepts the settings in .env.example', async () => {
    const example = parseEnv(
      await readFile(
        new URL('../../../../.env.example', import.meta.url),
        'utf8',
      ),
    );
    expect(() => parseEnvironment(example)).not.toThrow();
  });

  it('fills in defaults for the local stack', () => {
    expect(parseEnvironment(required)).toStrictEqual({
      commit: undefined,
      corsOrigins: ['http://localhost:5173'],
      databasePoolSize: undefined,
      databaseUrl: required.DATABASE_URL,
      graph: {
        password: required.NEO4J_PASSWORD,
        url: required.NEO4J_URI,
        username: required.NEO4J_USERNAME,
      },
      host: '127.0.0.1',
      logLevel: 'info',
      monitoring: { dsn: undefined, environment: undefined },
      noindex: false,
      port: 3_000,
      readers: { clientAddressHeader: undefined, forwardingSecret: undefined },
    });
  });

  it('reads a list of origins, a port, and how to tell readers apart', () => {
    const port = 8_443;
    const settings = parseEnvironment({
      ...required,
      CLIENT_ADDRESS_HEADER: 'Fly-Client-IP',
      CORS_ORIGINS: 'https://dubbddb.example, https://staging.dubbddb.example',
      PORT: String(port),
      READER_FORWARDING_SECRET: forwardingSecret,
    });
    expect(settings.corsOrigins).toStrictEqual([
      'https://dubbddb.example',
      'https://staging.dubbddb.example',
    ]);
    expect(settings.port).toBe(port);
    expect(settings.readers).toStrictEqual({
      clientAddressHeader: 'fly-client-ip',
      forwardingSecret,
    });
  });

  it('refuses a forwarding secret shorter than 32 random bytes', () => {
    expect(() =>
      parseEnvironment({
        ...required,
        READER_FORWARDING_SECRET: forwardingSecret.slice(1),
      }),
    ).toThrow(/READER_FORWARDING_SECRET/v);
  });

  it("reads Sentry's key and environment", () => {
    const settings = parseEnvironment({
      ...required,
      SENTRY_DSN: 'https://public@o0.ingest.sentry.io/1',
      SENTRY_ENVIRONMENT: 'staging',
    });
    expect(settings.monitoring).toStrictEqual({
      dsn: 'https://public@o0.ingest.sentry.io/1',
      environment: 'staging',
    });
  });

  it("reads Sentry's settings set to nothing as unset", () => {
    const settings = parseEnvironment({
      ...required,
      SENTRY_DSN: '',
      SENTRY_ENVIRONMENT: '',
    });
    expect(settings.monitoring).toStrictEqual({
      dsn: undefined,
      environment: undefined,
    });
  });

  it('reads whether to ask search engines not to index', () => {
    expect(parseEnvironment({ ...required, NOINDEX: 'true' }).noindex).toBe(
      true,
    );
  });

  it('reads the size of the Postgres pool', () => {
    const poolSize = 5;
    const settings = parseEnvironment({
      ...required,
      DATABASE_POOL_SIZE: String(poolSize),
    });
    expect(settings.databasePoolSize).toBe(poolSize);
  });

  it('refuses a Postgres pool with no connections', () => {
    expect(() =>
      parseEnvironment({ ...required, DATABASE_POOL_SIZE: '0' }),
    ).toThrow(/DATABASE_POOL_SIZE/v);
  });

  it('names every missing variable', () => {
    expect(() => parseEnvironment({})).toThrow(
      /DATABASE_URL[\s\S]*NEO4J_PASSWORD[\s\S]*NEO4J_URI[\s\S]*NEO4J_USERNAME/v,
    );
  });
});
