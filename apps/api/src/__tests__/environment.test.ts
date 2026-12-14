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
      port: 3_000,
      trustProxy: false,
    });
  });

  it('reads a list of origins, a port, and a proxy setting', () => {
    const port = 8_443;
    const settings = parseEnvironment({
      ...required,
      CORS_ORIGINS: 'https://dubbddb.example, https://staging.dubbddb.example',
      PORT: String(port),
      TRUST_PROXY: 'true',
    });
    expect(settings.corsOrigins).toStrictEqual([
      'https://dubbddb.example',
      'https://staging.dubbddb.example',
    ]);
    expect(settings.port).toBe(port);
    expect(settings.trustProxy).toBe(true);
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
