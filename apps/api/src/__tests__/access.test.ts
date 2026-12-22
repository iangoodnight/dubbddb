import { HttpStatus } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import type { HTTPMethods } from 'fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { accountOf } from '../access.ts';
import { buildApp } from '../app.ts';
import type { Role } from '../lib/auth/access.ts';
import { hasPermission, roles } from '../lib/auth/access.ts';
import { buildAppWithAccounts, webOrigin } from '../testing/accounts.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));

const accounts = await buildAppWithAccounts({ database, graph });
const { app } = accounts;

afterAll(async () => {
  await accounts[Symbol.asyncDispose]();
  await Promise.all([database.destroy(), graph.close()]);
});

/** A signed-in account of each role, by the cookie that carries its session. */
const sessions = new Map<Role, string>(
  await Promise.all(
    roles.map(async (role): Promise<[Role, string]> => {
      const { cookie } = await accounts.signIn({ role });
      return [role, cookie];
    }),
  ),
);

/**
 * Every route and the access it declares, with a random id in its path's
 * parameters. HEAD follows GET, and OPTIONS is answered for every path, so
 * neither is listed.
 */
const routes = app
  .accessTable()
  .filter(({ method }) => method !== 'HEAD' && method !== 'OPTIONS')
  .map((route) => {
    const id = randomUUID();
    return { ...route, url: route.url.replaceAll(':id', () => id) };
  });

/**
 * Each role against each route that needs a permission (ADR 0016), with whether
 * the role has it.
 */
const permissionChecks = routes.flatMap(({ access, method, url }) =>
  typeof access === 'object'
    ? roles.map((role) => ({
        isAllowed: hasPermission(role, access.permission),
        method,
        role,
        url,
      }))
    : [],
);

/**
 * Sends `method` to `url` as the web app would, with `cookie` when there is
 * one, and returns the status.
 */
async function statusOf(
  { method, url }: { readonly method: HTTPMethods; readonly url: string },
  cookie?: string,
): Promise<number> {
  const answer = await app.inject({
    headers: { origin: webOrigin, ...(cookie !== undefined && { cookie }) },
    method,
    url,
  });
  return answer.statusCode;
}

describe('the route table', () => {
  it('refuses a route that declares no access', async () => {
    const bare = await buildApp({
      corsOrigins: [],
      database,
      graph,
      version: '0.0.0',
    });
    expect(() =>
      bare.get(
        '/v1/undeclared',
        { config: { cacheControl: 'no-store' } },
        () => ({}),
      ),
    ).toThrow(/needs an access/v);
    await bare.close();
  });

  it('refuses a route that needs an account in an app without accounts', async () => {
    const bare = await buildApp({
      corsOrigins: [],
      database,
      graph,
      version: '0.0.0',
    });
    expect(() =>
      bare.get(
        '/v1/signed-in',
        { config: { access: 'signed-in', cacheControl: 'no-store' } },
        () => ({}),
      ),
    ).toThrow(/needs accounts/v);
    await bare.close();
  });

  it('fails a public route that reads the account, rather than guess', async () => {
    await using reader = await buildAppWithAccounts({ database, graph });
    reader.app.get(
      '/reads-account',
      { config: { access: 'public', cacheControl: 'no-store' } },
      (request) => accountOf(request),
    );
    const answer = await reader.app.inject({
      method: 'GET',
      url: '/reads-account',
    });
    expect(answer.statusCode).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
  });

  it.each(routes.filter(({ access }) => access !== 'public'))(
    '$method $url answers 401 without a session',
    async ({ method, url }) => {
      const answer = await app.inject({
        headers: { origin: webOrigin },
        method,
        url,
      });
      expect(answer.statusCode).toBe(HttpStatus.UNAUTHORIZED);
      expect(answer.headers['www-authenticate']).toBe(
        'Cookie realm="dubbddb", cookie-name="dubbddb.session"',
      );
    },
  );

  // A role without the permission gets 403 before the route reads anything.
  it.each(permissionChecks.filter(({ isAllowed }) => !isAllowed))(
    '$method $url refuses a $role',
    async (check) => {
      await expect(statusOf(check, sessions.get(check.role))).resolves.toBe(
        HttpStatus.FORBIDDEN,
      );
    },
  );

  // A role with it gets past, to whatever the route answers a request with no
  // body.
  it.each(permissionChecks.filter(({ isAllowed }) => isAllowed))(
    '$method $url lets a $role through',
    async (check) => {
      const status = await statusOf(check, sessions.get(check.role));
      expect([HttpStatus.FORBIDDEN, HttpStatus.UNAUTHORIZED]).not.toContain(
        status,
      );
    },
  );

  it.each(routes.filter(({ access }) => access === 'signed-in'))(
    '$method $url takes any signed-in account',
    async (route) => {
      const statuses = await Promise.all(
        roles.map(async (role) => await statusOf(route, sessions.get(role))),
      );
      for (const status of statuses) {
        expect([HttpStatus.FORBIDDEN, HttpStatus.UNAUTHORIZED]).not.toContain(
          status,
        );
      }
    },
  );
});

describe('the origin check', () => {
  it('refuses a write from another site', async () => {
    const answer = await app.inject({
      body: { token: 'anything' },
      headers: { origin: 'https://elsewhere.test' },
      method: 'PUT',
      url: '/v1/invitation',
    });
    expect(answer.statusCode).toBe(HttpStatus.FORBIDDEN);
  });

  it('refuses a write that says it is cross-site, without an Origin', async () => {
    const answer = await app.inject({
      body: { token: 'anything' },
      headers: { 'sec-fetch-site': 'cross-site' },
      method: 'PUT',
      url: '/v1/invitation',
    });
    expect(answer.statusCode).toBe(HttpStatus.FORBIDDEN);
  });

  it('lets through a write from no browser at all', async () => {
    const answer = await app.inject({
      body: { token: 'anything' },
      method: 'PUT',
      url: '/v1/invitation',
    });
    expect(answer.statusCode).toBe(HttpStatus.UNPROCESSABLE_CONTENT);
  });
});

describe('writes', () => {
  it('take JSON alone, and answer anything else with 415', async () => {
    const answer = await app.inject({
      body: 'token=anything',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: webOrigin,
      },
      method: 'PUT',
      url: '/v1/invitation',
    });
    expect(answer.statusCode).toBe(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    expect(answer.json()).toMatchObject({ code: 'unsupported_media_type' });
  });
});
