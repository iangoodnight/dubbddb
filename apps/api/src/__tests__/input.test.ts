import { HttpStatus } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { mergePatchMediaType } from '../conventions.ts';
import { jsonMediaType } from '../openapi.ts';
import { buildAppWithAccounts, webOrigin } from '../testing/accounts.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));

const accounts = await buildAppWithAccounts({ database, graph });
const { app } = accounts;

afterAll(async () => {
  await accounts[Symbol.asyncDispose]();
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * The session of an admin, whose role has every permission, so no route refuses
 * a request before it looks at what the request holds.
 */
const { cookie } = await accounts.signIn({ role: 'admin' });

/** Every write, by its method and path pattern, and a path that matches it. */
const writes = app
  .accessTable()
  .filter(({ method }) => !['GET', 'HEAD', 'OPTIONS'].includes(method))
  .map(({ method, url }) => ({
    method,
    path: url.replaceAll(':id', '00000000-0000-0000-0000-000000000000'),
    pattern: url,
  }));

/** Sends an empty object of `type` as the admin, from a page of the web app. */
async function send({
  method,
  type,
  url,
}: {
  readonly method: string;
  readonly type: string;
  readonly url: string;
}) {
  return await app.inject({
    body: '{}',
    headers: { 'content-type': type, cookie, origin: webOrigin },
    method,
    url,
  });
}

describe('a body of a type that the method doesn’t take', () => {
  it.each([
    ...writes.map((write) => ({ ...write, type: 'text/plain' })),
    ...writes
      .filter(({ method }) => method !== 'PATCH')
      .map((write) => ({ ...write, type: mergePatchMediaType })),
  ])(
    'is refused by $method $pattern when it’s $type',
    async ({ method, path, type }) => {
      const answer = await send({ method, type, url: path });
      expect(answer.statusCode).toBe(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
      expect(answer.json()).toMatchObject({ code: 'unsupported_media_type' });
    },
  );

  it('changes nothing for a method that the path doesn’t answer', async () => {
    const answer = await send({
      method: 'PATCH',
      type: jsonMediaType,
      url: '/health',
    });
    expect(answer.statusCode).toBe(HttpStatus.METHOD_NOT_ALLOWED);
  });
});
