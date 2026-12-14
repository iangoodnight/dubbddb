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
