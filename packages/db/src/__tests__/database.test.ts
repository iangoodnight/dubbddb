import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { createDatabase, lockTable, pingDatabase } from '../database.ts';

const database = createDatabase(inject('databaseUrl'));

// Nothing listens on port 1.
const unreachable = createDatabase('postgres://127.0.0.1:1/none');

afterAll(async () => {
  await Promise.all([database.destroy(), unreachable.destroy()]);
});

/**
 * Writes to the table of invitations, whose lock it needs though no row has its
 * id, and fails rather than wait for the lock for long.
 */
async function writeToInvitations(): Promise<void> {
  await database.transaction().execute(async (transaction) => {
    await sql`set local lock_timeout = '50ms'`.execute(transaction);
    await transaction
      .deleteFrom('invitation')
      .where('id', '=', randomUUID())
      .execute();
  });
}

describe('pingDatabase', () => {
  it('answers when Postgres does', async () => {
    await expect(pingDatabase(database)).resolves.toBeUndefined();
  });

  it("fails when Postgres doesn't answer", async () => {
    await expect(pingDatabase(unreachable)).rejects.toThrow('ECONNREFUSED');
  });
});

describe('lockTable', () => {
  it('keeps others from writing until the transaction ends', async () => {
    await database.transaction().execute(async (transaction) => {
      await lockTable(transaction, 'invitation');
      await expect(writeToInvitations()).rejects.toThrow('lock timeout');
    });
    await expect(writeToInvitations()).resolves.toBeUndefined();
  });

  it('lets others read meanwhile', async () => {
    await database.transaction().execute(async (transaction) => {
      await lockTable(transaction, 'invitation');
      await expect(
        database.selectFrom('invitation').select('id').execute(),
      ).resolves.toBeInstanceOf(Array);
    });
  });

  it('is refused outside a transaction', async () => {
    await expect(lockTable(database, 'invitation')).rejects.toThrow(
      'LOCK TABLE can only be used in transaction blocks',
    );
  });
});

describe('createDatabase', () => {
  it('opens no more connections than maxConnections', async () => {
    const maxConnections = 2;
    const queries = 4;
    await using pooled = createDatabase(inject('databaseUrl'), {
      maxConnections,
    });
    // Each query holds its connection a moment, so the ones beyond the
    // pool's size wait for one, and every connection opened shows up.
    const results = await Promise.all(
      Array.from(
        { length: queries },
        async () =>
          await sql<{
            pid: number;
          }>`select pg_backend_pid() as pid, pg_sleep(0.05)`.execute(pooled),
      ),
    );
    const connections = new Set(results.map(({ rows }) => rows[0]?.pid));
    expect(connections.size).toBe(maxConnections);
  });
});
