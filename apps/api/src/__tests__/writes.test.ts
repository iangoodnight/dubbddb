import type { ProblemCode } from '@dubbddb/contracts';
import {
  HttpStatus,
  isSuccessful,
  problemSchema,
  problemTypes,
} from '@dubbddb/contracts';
import type { Database, Kysely } from '@dubbddb/db';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it, vi } from 'vitest';

import { mergePatchMediaType } from '../conventions.ts';
import { csrfTokenHeader } from '../csrf.ts';
import { jsonMediaType } from '../openapi.ts';
import { buildAppWithAccounts } from '../testing/accounts.ts';

// No other file writes to this database, so a test can tell which requests wait
// for a lock, and whether one changed anything.
const quietDatabaseUrl = inject('quietDatabaseUrl');
const database = createDatabase(quietDatabaseUrl);
const graph = createGraph(inject('graphConnection'));

const accounts = await buildAppWithAccounts({
  database,
  graph,
  // The tests send more requests than a client may make in a minute.
  rateLimit: { max: 10_000, timeWindow: 60_000 },
});
const { app } = accounts;

afterAll(async () => {
  await accounts[Symbol.asyncDispose]();
  await Promise.all([database.destroy(), graph.close()]);
});

/** An admin, who may make every write. */
const admin = await accounts.signIn({ role: 'admin' });

/**
 * How many characters of a UUID tell the tests' public names apart, within the
 * names' 32.
 */
const nameSuffixLength = 8;

/** How long the tests wait for requests to reach a lock, in milliseconds. */
const lockTimeout = 10_000;

/** A request, to read or to write. */
interface ApiRequest {
  readonly body?: object;
  readonly cookie: string;
  readonly method: string;
  readonly url: string;
}

/** The headers that set a request's conditions. */
type Conditions = Readonly<
  Partial<Record<'if-match' | 'if-none-match', string>>
>;

/** The columns that a test reads of Postgres's view of its connections. */
interface Connection {
  readonly datname: string;
  readonly waitEventType: string;
}

/** A write that the API serves, and how to make it succeed. */
interface Write {
  /** Whether what it acts on is there beforehand. */
  readonly exists: boolean;
  /** Makes what the request needs, and returns the rest of the request. */
  readonly prepare: () => Promise<Omit<ApiRequest, 'method'>>;
  /** Its route's method and path pattern. */
  readonly route: string;
  /** What it acts on, in the tests' names. */
  readonly target: string;
}

/**
 * Every write under `/v1`, twice when what it acts on may or may not be there
 * beforehand.
 */
const writes: readonly Write[] = [
  {
    exists: true,
    prepare: async () => {
      const { cookie } = await accounts.signIn();
      return { body: { publicName: newName() }, cookie, url: '/v1/account' };
    },
    route: 'PATCH /v1/account',
    target: 'an account',
  },
  {
    exists: false,
    prepare: async () => {
      const { cookie } = await accounts.signIn();
      return agreementOf(cookie);
    },
    route: 'PUT /v1/account/license',
    target: 'a first agreement',
  },
  {
    exists: true,
    prepare: async () => {
      const { accountId, cookie } = await accounts.signIn();
      await database
        .updateTable('user')
        .set({ license: 'CC-BY-4.0', licenseAgreedAt: new Date() })
        .where('id', '=', accountId)
        .execute();
      return agreementOf(cookie);
    },
    route: 'PUT /v1/account/license',
    target: 'an earlier agreement',
  },
  {
    exists: true,
    prepare: async () => {
      const { accountId, cookie } = await accounts.signIn();
      return { cookie, url: `/v1/sessions/${await sessionOf(accountId)}` };
    },
    route: 'DELETE /v1/sessions/:id',
    target: 'a session',
  },
  {
    exists: true,
    prepare: async () => {
      const { accountId } = await accounts.signIn();
      return {
        body: { role: 'trusted' },
        cookie: admin.cookie,
        url: `/v1/accounts/${accountId}/role`,
      };
    },
    route: 'PUT /v1/accounts/:id/role',
    target: 'a role',
  },
  {
    exists: false,
    prepare: async () => {
      const { accountId } = await accounts.signIn();
      return suspensionOf(accountId);
    },
    route: 'PUT /v1/accounts/:id/suspension',
    target: 'a new suspension',
  },
  {
    exists: true,
    prepare: async () => suspensionOf(await suspendedAccount()),
    route: 'PUT /v1/accounts/:id/suspension',
    target: 'an earlier suspension',
  },
  {
    exists: true,
    prepare: async () => ({
      cookie: admin.cookie,
      url: `/v1/accounts/${await suspendedAccount()}/suspension`,
    }),
    route: 'DELETE /v1/accounts/:id/suspension',
    target: 'a suspension',
  },
  {
    exists: false,
    prepare: async () => {
      const { token } = await makeInvitation();
      return { body: { token }, cookie: '', url: '/v1/invitation' };
    },
    route: 'PUT /v1/invitation',
    target: 'a first invitation to hold',
  },
  {
    exists: true,
    prepare: async () => {
      const { token } = await makeInvitation();
      return {
        body: { token },
        cookie: `${accounts.auth.invitationCookieName}=an-earlier-one`,
        url: '/v1/invitation',
      };
    },
    route: 'PUT /v1/invitation',
    target: 'the invitation held',
  },
  {
    exists: true,
    // eslint-disable-next-line @typescript-eslint/require-await -- The other writes wait for what they act on, and the list of invitations is always there.
    prepare: async () => ({ cookie: admin.cookie, url: '/v1/invitations' }),
    route: 'POST /v1/invitations',
    target: 'the invitations',
  },
  {
    exists: true,
    prepare: async () => {
      const { id } = await makeInvitation();
      return { cookie: admin.cookie, url: `/v1/invitations/${id}` };
    },
    route: 'DELETE /v1/invitations/:id',
    target: 'an invitation',
  },
];

/**
 * The writes whose path answers GET too, so that a client can hold a tag for
 * what they act on.
 */
const taggedWrites = writes.filter(({ route }) => {
  const pattern = route.slice(route.indexOf(' ') + 1);
  return app.routeTable().get(pattern)?.includes('GET') ?? false;
});

/** The rest of the request that agrees to the license, as `cookie`'s account. */
function agreementOf(cookie: string): Omit<ApiRequest, 'method'> {
  return {
    body: { license: 'CC0-1.0' },
    cookie,
    url: '/v1/account/license',
  };
}

/** Every row that a write can change. */
async function everyRow() {
  const [invitations, sessions, users] = await Promise.all([
    database.selectFrom('invitation').selectAll().orderBy('id').execute(),
    database.selectFrom('session').selectAll().orderBy('id').execute(),
    database.selectFrom('user').selectAll().orderBy('id').execute(),
  ]);
  return { invitations, sessions, users };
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
async function makeInvitation(): Promise<{
  readonly id: string;
  readonly token: string;
}> {
  const made = await send({
    cookie: admin.cookie,
    method: 'POST',
    url: '/v1/invitations',
  });
  return made.json<{ id: string; token: string }>();
}

/** A public name no other test uses. */
function newName(): string {
  return `Curator ${randomUUID().slice(0, nameSuffixLength)}`;
}

/** The request that `write` makes, with what it needs made ready. */
async function requestOf({ prepare, route }: Write): Promise<ApiRequest> {
  return {
    ...(await prepare()),
    method: route.slice(0, route.indexOf(' ')),
  };
}

/** Sends a request as the web app would, with `headers` over its own. */
async function send(
  { body, cookie, method, url }: ApiRequest,
  headers: Readonly<Record<string, string>> = {},
) {
  const contentType = method === 'PATCH' ? mergePatchMediaType : jsonMediaType;
  return await app.inject({
    headers: {
      ...accounts.headersFor(cookie),
      ...(body !== undefined && { 'content-type': contentType }),
      ...headers,
    },
    method,
    url,
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

/**
 * Sends `requests`, all with `conditions`, while a transaction holds the lock
 * that `hold` takes, which each of them needs before it can write. Once all of
 * them wait for it, the transaction commits, and they go on, one after the
 * other. Returns their statuses in ascending order, since either of two can go
 * first.
 */
async function sendAtOnce(
  requests: readonly ApiRequest[],
  hold: (transaction: Kysely<Database>) => Promise<unknown>,
  conditions: Conditions = {},
): Promise<readonly number[]> {
  const { sent } = await database.transaction().execute(async (transaction) => {
    await hold(transaction);
    const pending = Promise.all(
      requests.map(async (request) => await send(request, conditions)),
    );
    await untilWaiting(requests.length);
    // Wrapped, since the transaction would wait for a bare promise, and the
    // answers wait for the transaction.
    return { sent: pending };
  });
  const answers = await sent;
  return answers
    .map(({ statusCode }) => statusCode)
    .toSorted((left, right) => left - right);
}

/** The id of an account's one session. */
async function sessionOf(accountId: string): Promise<string> {
  const { id } = await database
    .selectFrom('session')
    .select('id')
    .where('userId', '=', accountId)
    .executeTakeFirstOrThrow();
  return id;
}

/** The request that signs in to `email`'s account, with a new code. */
async function signInOf(email: string): Promise<ApiRequest> {
  await send({
    body: { email, type: 'sign-in' },
    cookie: '',
    method: 'POST',
    url: '/auth/email-otp/send-verification-otp',
  });
  const sent = accounts.codes.findLast((message) => message.email === email);
  return {
    body: { email, otp: sent?.code ?? '' },
    cookie: '',
    method: 'POST',
    url: '/auth/sign-in/email-otp',
  };
}

/** The id of a new account that the admin has suspended. */
async function suspendedAccount(): Promise<string> {
  const { accountId } = await accounts.signIn();
  await send({ ...suspensionOf(accountId), method: 'PUT' });
  return accountId;
}

/** The rest of the request that suspends an account, as the admin. */
function suspensionOf(accountId: string): Omit<ApiRequest, 'method'> {
  return {
    body: { reason: `A test of ${newName()}.` },
    cookie: admin.cookie,
    url: `/v1/accounts/${accountId}/suspension`,
  };
}

/** The `ETag` that a GET of `url` sends now, to `cookie`'s account. */
async function tagAt({
  cookie,
  url,
}: Pick<ApiRequest, 'cookie' | 'url'>): Promise<string> {
  const read = await send({ cookie, method: 'GET', url });
  expect(read.statusCode).toBe(HttpStatus.OK);
  return String(read.headers.etag);
}

/** Waits until `count` of the API's connections are waiting for a lock. */
async function untilWaiting(count: number): Promise<void> {
  await vi.waitFor(
    async () => {
      await expect(waitingConnections()).resolves.toBe(count);
    },
    { timeout: lockTimeout },
  );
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

describe('every write under /v1', () => {
  it('is among these tests', () => {
    const routes = app
      .accessTable()
      .filter(
        ({ method, url }) =>
          !['GET', 'HEAD', 'OPTIONS'].includes(method) &&
          // Better Auth's writes, and the providers' callbacks, take no
          // conditions.
          !url.startsWith('/auth/'),
      )
      .map(({ method, url }) => `${method} ${url}`);
    expect(new Set(writes.map(({ route }) => route))).toStrictEqual(
      new Set(routes),
    );
  });

  it('is sent a tag in these tests when its path answers GET', () => {
    // With no such write, the tests that send a tag would pass unrun.
    expect(taggedWrites).not.toHaveLength(0);
  });
});

describe('a write whose condition is false, or can’t be read', () => {
  const refusals: readonly (Write & {
    readonly code: ProblemCode;
    readonly conditions: Conditions;
  })[] = writes.flatMap((write) => [
    {
      ...write,
      code: 'precondition_failed',
      conditions: { 'if-match': '"another"' },
    },
    {
      ...write,
      code: 'precondition_failed',
      conditions: write.exists ? { 'if-none-match': '*' } : { 'if-match': '*' },
    },
    {
      ...write,
      code: 'invalid_request',
      conditions: { 'if-none-match': 'unquoted' },
    },
  ]);

  it.each(refusals)(
    'changes nothing: $route on $target, with $conditions',
    async ({ code, conditions, ...write }) => {
      const request = await requestOf(write);
      const before = await everyRow();
      const refused = await send(request, conditions);
      expect(refused.statusCode).toBe(problemTypes[code].status);
      expect(problemSchema.parse(refused.json()).code).toBe(code);
      expect(refused.headers['set-cookie']).toBeUndefined();
      await expect(everyRow()).resolves.toStrictEqual(before);
    },
  );
});

describe('a write whose condition is true, or that has none', () => {
  const acceptances: readonly (Write & { readonly conditions: Conditions })[] =
    writes.flatMap((write) => [
      { ...write, conditions: {} },
      {
        ...write,
        conditions: write.exists
          ? { 'if-match': '*' }
          : { 'if-none-match': '*' },
      },
      { ...write, conditions: { 'if-none-match': '"another"' } },
    ]);

  it.each(acceptances)(
    'goes ahead: $route on $target, with $conditions',
    async ({ conditions, ...write }) => {
      const request = await requestOf(write);
      const before = await everyRow();
      const taken = await send(request, conditions);
      expect(isSuccessful(taken.statusCode)).toBe(true);
      // Holding an invitation changes the browser's cookie, and no row.
      expect({
        cookie: taken.headers['set-cookie'],
        rows: await everyRow(),
      }).not.toStrictEqual({ cookie: undefined, rows: before });
    },
  );
});

describe('a write to a path that answers GET', () => {
  it.each(taggedWrites)(
    'goes ahead with the tag that GET sends now: $route',
    async (write) => {
      const request = await requestOf(write);
      const tag = await tagAt(request);
      const taken = await send(request, { 'if-match': `"another", ${tag}` });
      expect(isSuccessful(taken.statusCode)).toBe(true);
    },
  );

  it.each(
    taggedWrites.flatMap((write) => [
      { ...write, header: 'if-match', prefix: 'W/' },
      { ...write, header: 'if-none-match', prefix: '' },
      { ...write, header: 'if-none-match', prefix: 'W/' },
    ]),
  )(
    'changes nothing with that tag in $header, after "$prefix": $route',
    async ({ header, prefix, ...write }) => {
      const request = await requestOf(write);
      const tag = await tagAt(request);
      const before = await everyRow();
      const refused = await send(request, { [header]: `${prefix}${tag}` });
      expect(refused.statusCode).toBe(HttpStatus.PRECONDITION_FAILED);
      await expect(everyRow()).resolves.toStrictEqual(before);
    },
  );

  it('changes nothing with a tag from before another change', async () => {
    const { cookie } = await accounts.signIn();
    const request = { cookie, method: 'PATCH', url: '/v1/account' };
    const tag = await tagAt(request);
    const publicName = newName();
    const first = await send(
      { ...request, body: { publicName } },
      { 'if-match': tag },
    );
    expect(first.statusCode).toBe(HttpStatus.OK);
    const second = await send(
      { ...request, body: { publicName: newName() } },
      { 'if-match': tag },
    );
    expect(second.statusCode).toBe(HttpStatus.PRECONDITION_FAILED);
    const read = await send({ cookie, method: 'GET', url: '/v1/account' });
    expect(read.json()).toMatchObject({ publicName });
  });
});

describe('a false condition', () => {
  /** The most bytes a body may hold, as docs/conventions/http-api.md says. */
  const bodyLimit = 1_048_576;
  const stale: Conditions = { 'if-match': '"another"' };

  it.each([
    {
      because: 'it brings no session',
      changes: { cookie: '' },
      headers: {},
      status: HttpStatus.UNAUTHORIZED,
    },
    {
      because: 'it comes from another site',
      changes: {},
      headers: { origin: 'https://elsewhere.example' },
      status: HttpStatus.FORBIDDEN,
    },
    {
      because: 'it lacks its session’s CSRF token',
      changes: {},
      headers: { [csrfTokenHeader]: '' },
      status: HttpStatus.FORBIDDEN,
    },
    {
      because: 'its body is over the size limit',
      changes: { body: { role: 'a'.repeat(bodyLimit) } },
      headers: {},
      status: HttpStatus.CONTENT_TOO_LARGE,
    },
    {
      because: 'its body is of another type',
      changes: {},
      headers: { 'content-type': 'text/plain' },
      status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    },
    {
      because: 'its body fails its schema',
      changes: { body: { role: 'nobody' } },
      headers: {},
      status: HttpStatus.UNPROCESSABLE_CONTENT,
    },
    {
      because: 'its target isn’t there',
      changes: { url: `/v1/accounts/${randomUUID()}/role` },
      headers: {},
      status: HttpStatus.NOT_FOUND,
    },
    {
      because: 'its target is out of its reach',
      changes: { url: `/v1/accounts/${admin.accountId}/role` },
      headers: {},
      status: HttpStatus.FORBIDDEN,
    },
  ])(
    'leaves a request its $status when $because',
    async ({ changes, headers, status }) => {
      const { accountId } = await accounts.signIn();
      const refused = await send(
        {
          body: { role: 'trusted' },
          cookie: admin.cookie,
          method: 'PUT',
          url: `/v1/accounts/${accountId}/role`,
          ...changes,
        },
        { ...stale, ...headers },
      );
      expect(refused.statusCode).toBe(status);
    },
  );

  it('leaves a moderator the 403 for a role that only an admin grants', async () => {
    const moderator = await accounts.signIn({ role: 'moderator' });
    const { accountId } = await accounts.signIn();
    const refused = await send(
      {
        body: { role: 'moderator' },
        cookie: moderator.cookie,
        method: 'PUT',
        url: `/v1/accounts/${accountId}/role`,
      },
      stale,
    );
    expect(refused.statusCode).toBe(HttpStatus.FORBIDDEN);
  });

  it.each([
    `/v1/accounts/${randomUUID()}/suspension`,
    `/v1/invitations/${randomUUID()}`,
    `/v1/sessions/${randomUUID()}`,
  ])('leaves DELETE its 404 when nothing is at %s', async (url) => {
    const refused = await send(
      { cookie: admin.cookie, method: 'DELETE', url },
      stale,
    );
    expect(refused.statusCode).toBe(HttpStatus.NOT_FOUND);
  });

  it('leaves DELETE its 404 for an account that isn’t suspended', async () => {
    const { accountId } = await accounts.signIn();
    const refused = await send(
      {
        cookie: admin.cookie,
        method: 'DELETE',
        url: `/v1/accounts/${accountId}/suspension`,
      },
      stale,
    );
    expect(refused.statusCode).toBe(HttpStatus.NOT_FOUND);
  });

  it('leaves an unusable invitation its 422', async () => {
    const refused = await send(
      {
        body: { token: 'no-such-token' },
        cookie: '',
        method: 'PUT',
        url: '/v1/invitation',
      },
      stale,
    );
    expect(refused.json()).toMatchObject({ code: 'unusable_invitation' });
  });

  it('comes before a conflict, which only the write finds', async () => {
    const [first, second] = await Promise.all([
      accounts.signIn(),
      accounts.signIn(),
    ]);
    const request = {
      body: { publicName: newName() },
      method: 'PATCH',
      url: '/v1/account',
    };
    await send({ ...request, cookie: first.cookie });
    const refused = await send({ ...request, cookie: second.cookie }, stale);
    expect(refused.statusCode).toBe(HttpStatus.PRECONDITION_FAILED);
    const conflicting = await send(
      { ...request, cookie: second.cookie },
      { 'if-match': '*' },
    );
    expect(conflicting.statusCode).toBe(HttpStatus.CONFLICT);
  });
});

describe('two writes at once', () => {
  it('change an account once for one tag', async () => {
    const { accountId, cookie } = await accounts.signIn();
    const request = { cookie, method: 'PATCH', url: '/v1/account' };
    const tag = await tagAt(request);
    const statuses = await sendAtOnce(
      [
        { ...request, body: { publicName: newName() } },
        { ...request, body: { publicName: newName() } },
      ],
      async (transaction) => {
        await lockAccount(transaction, accountId);
      },
      { 'if-match': tag },
    );
    expect(statuses).toStrictEqual([
      HttpStatus.OK,
      HttpStatus.PRECONDITION_FAILED,
    ]);
  });

  it('make one invitation for one tag of the list', async () => {
    const request = {
      cookie: admin.cookie,
      method: 'POST',
      url: '/v1/invitations',
    };
    const tag = await tagAt(request);
    const before = await everyRow();
    const statuses = await sendAtOnce(
      [request, request],
      // An invitation refers to the account that makes it, so making one waits
      // for the account.
      async (transaction) => {
        await lockAccount(transaction, admin.accountId);
      },
      { 'if-match': tag },
    );
    expect(statuses).toStrictEqual([
      HttpStatus.CREATED,
      HttpStatus.PRECONDITION_FAILED,
    ]);
    const after = await everyRow();
    expect(after.invitations).toHaveLength(before.invitations.length + 1);
  });

  it('record one agreement when both ask for the first', async () => {
    const { accountId, cookie } = await accounts.signIn();
    const request = { ...agreementOf(cookie), method: 'PUT' };
    const statuses = await sendAtOnce(
      [request, request],
      async (transaction) => {
        await lockAccount(transaction, accountId);
      },
      { 'if-none-match': '*' },
    );
    expect(statuses).toStrictEqual([
      HttpStatus.CREATED,
      HttpStatus.PRECONDITION_FAILED,
    ]);
  });

  it.each([
    {
      conditions: { 'if-none-match': '*' },
      expected: [HttpStatus.CREATED, HttpStatus.PRECONDITION_FAILED],
    },
    // The second replaces the first's reason.
    { conditions: {}, expected: [HttpStatus.OK, HttpStatus.CREATED] },
  ])(
    'suspend an account once, with $conditions',
    async ({ conditions, expected }) => {
      const { accountId } = await accounts.signIn();
      const statuses = await sendAtOnce(
        [
          { ...suspensionOf(accountId), method: 'PUT' },
          { ...suspensionOf(accountId), method: 'PUT' },
        ],
        async (transaction) => {
          await lockAccount(transaction, accountId);
        },
        conditions,
      );
      expect(statuses).toStrictEqual(expected);
    },
  );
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

  it('can’t end a session that has ended', async () => {
    const { accountId, cookie } = await accounts.signIn();
    const id = await sessionOf(accountId);
    const statuses = await sendAtOnce(
      [{ cookie, method: 'DELETE', url: `/v1/sessions/${id}` }],
      async (transaction) => {
        await transaction.deleteFrom('session').where('id', '=', id).execute();
      },
    );
    expect(statuses).toStrictEqual([HttpStatus.NOT_FOUND]);
  });
});

describe('a sign-in that a suspension overtakes', () => {
  it('is refused as a later one is, and leaves no session', async () => {
    const email = `${randomUUID()}@dubbddb.test`;
    const { accountId } = await accounts.signIn({ email });
    const signIn = await signInOf(email);
    const { sent } = await database
      .transaction()
      .execute(async (transaction) => {
        // The suspension stops at the account's session, which this locks, with
        // the account marked and nothing committed. So the sign-in finds the
        // account as it was, and then waits to write its own session.
        await transaction
          .selectFrom('session')
          .select('id')
          .where('userId', '=', accountId)
          .forUpdate()
          .execute();
        const suspending = send({ ...suspensionOf(accountId), method: 'PUT' });
        await untilWaiting(1);
        const both = [suspending, send(signIn)] as const;
        await untilWaiting(both.length);
        return { sent: Promise.all(both) };
      });
    const [suspended, overtaken] = await sent;
    expect(suspended.statusCode).toBe(HttpStatus.CREATED);
    expect(overtaken.statusCode).toBe(HttpStatus.FORBIDDEN);
    expect(overtaken.headers['set-cookie']).toBeUndefined();
    await expect(
      database
        .selectFrom('session')
        .select('id')
        .where('userId', '=', accountId)
        .execute(),
    ).resolves.toStrictEqual([]);
    const later = await send(await signInOf(email));
    expect(overtaken.json()).toStrictEqual(later.json());
  });

  it('is refused even if the suspension let it write its session', async () => {
    const email = `${randomUUID()}@dubbddb.test`;
    const { accountId } = await accounts.signIn({ email });
    const statuses = await sendAtOnce(
      [await signInOf(email)],
      // Unlike the route, this doesn't lock the account before it writes to it,
      // and writing alone keeps no session from being made.
      async (transaction) => {
        await transaction
          .updateTable('user')
          .set({ banned: true })
          .where('id', '=', accountId)
          .execute();
      },
    );
    expect(statuses).toStrictEqual([HttpStatus.FORBIDDEN]);
  });
});
