import { sql } from 'kysely';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { createDatabase, pingDatabase } from '../database.ts';

const database = createDatabase(inject('databaseUrl'));

// Nothing listens on port 1.
const unreachable = createDatabase('postgres://127.0.0.1:1/none');

afterAll(async () => {
  await Promise.all([database.destroy(), unreachable.destroy()]);
});

describe('pingDatabase', () => {
  it('answers when Postgres does', async () => {
    await expect(pingDatabase(database)).resolves.toBeUndefined();
  });

  it("fails when Postgres doesn't answer", async () => {
    await expect(pingDatabase(unreachable)).rejects.toThrow('ECONNREFUSED');
  });
});

describe('createDatabase', () => {
  it('opens no more connections than maxConnections', async () => {
    const maxConnections = 2;
    const queries = 4;
    const pooled = createDatabase(inject('databaseUrl'), { maxConnections });
    try {
      // Each query holds its connection a moment, so the ones beyond the
      // pool's size wait for one, and every connection opened shows up.
      const results = await Promise.all(
        Array.from({ length: queries }, async () =>
          sql<{
            pid: number;
          }>`select pg_backend_pid() as pid, pg_sleep(0.05)`.execute(pooled),
        ),
      );
      const connections = new Set(results.map(({ rows }) => rows[0]?.pid));
      expect(connections.size).toBe(maxConnections);
    } finally {
      await pooled.destroy();
    }
  });
});
