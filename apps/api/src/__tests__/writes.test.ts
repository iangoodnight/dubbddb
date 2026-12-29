import { HttpStatus } from '@dubbddb/contracts';
import type { Database, Kysely } from '@dubbddb/db';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { afterAll, describe, expect, inject, it, vi } from 'vitest';

import { jsonMediaType } from '../openapi.ts';
import { buildAppWithAccounts, webOrigin } from '../testing/accounts.ts';

// No other file writes to this database, so a test can tell which requests wait
// for a lock.
const quietDatabaseUrl = inject('quietDatabaseUrl');
const database = createDatabase(quietDatabaseUrl);
const graph = createGraph(inject('graphConnection'));

const accounts = await buildAppWithAccounts({ database, graph });
const { app } = accounts;

afterAll(async () => {
  await accounts[Symbol.asyncDispose]();
  await Promise.all([database.destroy(), graph.close()]);
});

/** An admin, who may make every write. */
const admin = await accounts.signIn({ role: 'admin' });

/** How long the tests wait for requests to reach a lock, in milliseconds. */
const lockTimeout = 10_000;

/** A request, to read or to write. */
interface ApiRequest {
  readonly body?: object;
  readonly cookie: string;
  readonly method: string;
  readonly url: string;
}

/** The columns that a test reads of Postgres's view of its connections. */
interface Connection {
  readonly datname: string;
  readonly waitEventType: string;
}

/** Locks an account's row, as a write to the account does. */
async function lockAccount(
  transaction: Kysely<Database>,
  accountId: string,
): Promise<void> {
  await transaction
    .selectFrom('user')
    .select('id')
    .where('id', '=', accountId)
    .forUpdate()
    .execute();
}

/** Makes an invitation, as the admin. */
async function makeInvitation(): Promise<{ readonly id: string }> {
  const made = await send({
    cookie: admin.cookie,
    method: 'POST',
    url: '/v1/invitations',
  });
  return made.json<{ id: string }>();
}

/** Sends a request as the web app would. */
async function send({ body, cookie, method, url }: ApiRequest) {
  return await app.inject({
    headers: {
      cookie,
      origin: webOrigin,
      ...(body !== undefined && { 'content-type': jsonMediaType }),
    },
    method,
    url,
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

/**
 * Sends `requests` while a transaction holds the lock that `hold` takes, which
 * each of them needs before it can write. Once all of them wait for it, the
 * transaction commits, and they go on, one after the other. Returns their
 * statuses in ascending order, since either of two can go first.
 */
async function sendAtOnce(
  requests: readonly ApiRequest[],
  hold: (transaction: Kysely<Database>) => Promise<unknown>,
): Promise<readonly number[]> {
  const { sent } = await database.transaction().execute(async (transaction) => {
    await hold(transaction);
    const pending = Promise.all(
      requests.map(async (request) => await send(request)),
    );
    await vi.waitFor(
      async () => {
        await expect(waitingConnections()).resolves.toBe(requests.length);
      },
      { timeout: lockTimeout },
    );
    // Wrapped, since the transaction would wait for a bare promise, and the
    // answers wait for the transaction.
    return { sent: pending };
  });
  const answers = await sent;
  return answers
    .map(({ statusCode }) => statusCode)
    .toSorted((left, right) => left - right);
}

/** The rest of the request that suspends an account, as the admin. */
function suspensionOf(accountId: string): Omit<ApiRequest, 'method'> {
  return {
    body: { reason: 'A test of two writes at once.' },
    cookie: admin.cookie,
    url: `/v1/accounts/${accountId}/suspension`,
  };
}

/** How many of the API's connections are waiting for a lock. */
async function waitingConnections(): Promise<number> {
  const waiting = await database
    .$extendTables<{ pgStatActivity: Connection }>()
    .selectFrom('pgStatActivity')
    .select('datname')
    .where('datname', '=', new URL(quietDatabaseUrl).pathname.slice(1))
    .where('waitEventType', '=', 'Lock')
    .execute();
  return waiting.length;
}

describe('two writes at once', () => {
  it('make one suspension, whose reason the second replaces', async () => {
    const { accountId } = await accounts.signIn();
    const statuses = await sendAtOnce(
      [
        { ...suspensionOf(accountId), method: 'PUT' },
        { ...suspensionOf(accountId), method: 'PUT' },
      ],
      async (transaction) => {
        await lockAccount(transaction, accountId);
      },
    );
    expect(statuses).toStrictEqual([HttpStatus.OK, HttpStatus.CREATED]);
  });
});

describe('a write whose target changes while it waits', () => {
  it('can’t suspend an account that has become a moderator', async () => {
    const { cookie } = await accounts.signIn({ role: 'moderator' });
    const { accountId } = await accounts.signIn();
    const statuses = await sendAtOnce(
      [{ ...suspensionOf(accountId), cookie, method: 'PUT' }],
      async (transaction) => {
        await transaction
          .updateTable('user')
          .set({ role: 'moderator' })
          .where('id', '=', accountId)
          .execute();
      },
    );
    expect(statuses).toStrictEqual([HttpStatus.FORBIDDEN]);
  });

  it('can’t revoke an invitation that has been used', async () => {
    const { id } = await makeInvitation();
    const { cookie } = admin;
    const statuses = await sendAtOnce(
      [{ cookie, method: 'DELETE', url: `/v1/invitations/${id}` }],
      async (transaction) => {
        await transaction
          .updateTable('invitation')
          .set({ usedAt: new Date() })
          .where('id', '=', id)
          .execute();
      },
    );
    expect(statuses).toStrictEqual([HttpStatus.NOT_FOUND]);
  });
});
