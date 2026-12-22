import type { Insertable, Kysely } from 'kysely';
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import type { Database } from '../database.ts';
import { createDatabase } from '../database.ts';
import type { User } from '../schema.ts';
import { rolledBack } from '../testing/transactions.ts';

const database = createDatabase(inject('databaseUrl'));

afterAll(async () => {
  await database.destroy();
});

/**
 * How long the sessions and invitations in these tests last, in milliseconds: a
 * day.
 */
const lifetime = 86_400_000;

/** A token's hash as the invitations keep it: SHA-256, in hexadecimal. */
const tokenHash = createHash('sha256').update('a token').digest('hex');

/** Inserts a fictional account with `values`, and returns its id. */
async function insertAccount(
  transaction: Kysely<Database>,
  values: Partial<Insertable<User>> = {},
): Promise<string> {
  const { id } = await transaction
    .insertInto('user')
    .values({
      email: `${randomUUID()}@dubbddb.test`,
      name: '',
      ...values,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}

/** A moment a day from now, when the tests' sessions and invitations expire. */
function tomorrow(): Date {
  return new Date(Date.now() + lifetime);
}

describe('user', () => {
  it('starts an account as a contributor, without a public name', async () => {
    await rolledBack(database, async (transaction) => {
      const id = await insertAccount(transaction);
      const account = await transaction
        .selectFrom('user')
        .select(['role', 'publicName', 'banned', 'emailVerified'])
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
      expect(account).toMatchObject({
        banned: false,
        emailVerified: false,
        role: 'contributor',
      });
      expect(account.publicName).toBeNull();
    });
  });

  it('keeps public names unique whatever their case', async () => {
    await rolledBack(database, async (transaction) => {
      await insertAccount(transaction, { publicName: 'Ada' });
      await expect(
        insertAccount(transaction, { publicName: 'ADA' }),
      ).rejects.toThrow(/user_public_name_key/v);
    });
  });

  it('refuses a license without the time it was agreed to', async () => {
    await rolledBack(database, async (transaction) => {
      await expect(
        insertAccount(transaction, { license: 'CC0-1.0' }),
      ).rejects.toThrow(/check constraint/v);
    });
  });

  it('keeps no picture', async () => {
    await rolledBack(database, async (transaction) => {
      await expect(
        insertAccount(transaction, { image: 'https://example.test/ada.png' }),
      ).rejects.toThrow(/user_image_check/v);
    });
  });

  it('keeps no name from a provider', async () => {
    await rolledBack(database, async (transaction) => {
      await expect(
        insertAccount(transaction, { name: 'Ada Example' }),
      ).rejects.toThrow(/user_name_check/v);
    });
  });
});

describe('account', () => {
  it("keeps no provider's tokens, and no password", async () => {
    await rolledBack(database, async (transaction) => {
      const userId = await insertAccount(transaction);
      const withToken = transaction.insertInto('account').values({
        accessToken: 'a-token',
        accountId: '12345',
        providerId: 'github',
        userId,
      });
      await expect(withToken.execute()).rejects.toThrow(/account_check/v);
    });
  });

  it('gives each provider account to one dubbddb account', async () => {
    await rolledBack(database, async (transaction) => {
      const signIn = { accountId: '12345', providerId: 'github' };
      const [first, second] = await Promise.all([
        insertAccount(transaction),
        insertAccount(transaction),
      ]);
      await transaction
        .insertInto('account')
        .values({ ...signIn, userId: first })
        .execute();
      const again = transaction
        .insertInto('account')
        .values({ ...signIn, userId: second });
      await expect(again.execute()).rejects.toThrow(
        /account_provider_id_account_id_key/v,
      );
    });
  });
});

describe('deleting an account', () => {
  it('deletes its sessions and providers, and keeps the invitations it made', async () => {
    await rolledBack(database, async (transaction) => {
      const userId = await insertAccount(transaction);
      await transaction
        .insertInto('session')
        .values({ expiresAt: tomorrow(), token: randomUUID(), userId })
        .execute();
      await transaction
        .insertInto('account')
        .values({ accountId: '12345', providerId: 'discord', userId })
        .execute();
      const { id: invitationId } = await transaction
        .insertInto('invitation')
        .values({ createdBy: userId, expiresAt: tomorrow(), tokenHash })
        .returning('id')
        .executeTakeFirstOrThrow();
      await transaction.deleteFrom('user').where('id', '=', userId).execute();
      const sessions = transaction
        .selectFrom('session')
        .select('id')
        .where('userId', '=', userId);
      const accounts = transaction
        .selectFrom('account')
        .select('id')
        .where('userId', '=', userId);
      const invitation = transaction
        .selectFrom('invitation')
        .select('createdBy')
        .where('id', '=', invitationId);
      await expect(sessions.execute()).resolves.toHaveLength(0);
      await expect(accounts.execute()).resolves.toHaveLength(0);
      const { createdBy } = await invitation.executeTakeFirstOrThrow();
      expect(createdBy).toBeNull();
    });
  });
});

describe('invitation', () => {
  it('refuses one that was both used and revoked', async () => {
    await rolledBack(database, async (transaction) => {
      const now = new Date();
      const usedAndRevoked = transaction.insertInto('invitation').values({
        expiresAt: tomorrow(),
        revokedAt: now,
        tokenHash,
        usedAt: now,
      });
      await expect(usedAndRevoked.execute()).rejects.toThrow(
        /invitation_check/v,
      );
    });
  });

  it('keeps only a hash of its token', async () => {
    await rolledBack(database, async (transaction) => {
      const withToken = transaction
        .insertInto('invitation')
        .values({ expiresAt: tomorrow(), tokenHash: 'not-a-hash' });
      await expect(withToken.execute()).rejects.toThrow(
        /invitation_token_hash_check/v,
      );
    });
  });
});
