import { HttpStatus } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { latestMessageTo } from '@dubbddb/testing';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { createInvitation, invitationStore } from '../invitations.ts';
import { createMailer } from '../lib/email/email.ts';
import { sendCodesBy } from '../sign-in-mail.ts';
import {
  buildAppWithAccounts,
  cookieFrom,
  webOrigin,
} from '../testing/accounts.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));
const mailpit = inject('mailpit');

const accounts = await buildAppWithAccounts({ database, graph });
const { app, codes } = accounts;

afterAll(async () => {
  await accounts[Symbol.asyncDispose]();
  await Promise.all([database.destroy(), graph.close()]);
});

/** How long the tests' invitations work, in milliseconds: an hour. */
const invitationLifetime = 3_600_000;

/** Holds an invitation of `role`, and returns the cookie that brings it. */
async function holdInvitation(): Promise<string> {
  const { token } = await createInvitation(database, {
    lifetime: invitationLifetime,
    role: 'contributor',
  });
  const held = await app.inject({
    body: { token },
    headers: { origin: webOrigin },
    method: 'PUT',
    url: '/v1/invitation',
  });
  expect(held.statusCode).toBe(HttpStatus.CREATED);
  return cookieFrom(held.headers['set-cookie'], 'dubbddb.invitation') ?? '';
}

/** A fresh address, so each test's codes are its own. */
function newAddress(): string {
  return `${randomUUID()}@dubbddb.test`;
}

/**
 * Asks for a code for `email`, with `cookie`, as the web app's sign-in page
 * does.
 */
async function requestCode(email: string, cookie = '') {
  return await app.inject({
    body: { email, type: 'sign-in' },
    headers: { cookie, origin: webOrigin },
    method: 'POST',
    url: '/auth/email-otp/send-verification-otp',
  });
}

describe('signing in with a code', () => {
  it('makes an account for someone with an invitation, as a contributor', async () => {
    const { cookie } = await accounts.signIn();
    const account = await app.inject({
      headers: { cookie },
      method: 'GET',
      url: '/v1/account',
    });
    expect(account.statusCode).toBe(HttpStatus.OK);
    expect(account.json()).toMatchObject({ role: 'contributor' });
    expect(account.json()).not.toHaveProperty('publicName');
  });

  it('sends no code to an address without an account or an invitation', async () => {
    const email = newAddress();
    const answer = await requestCode(email);
    expect(answer.statusCode).toBe(HttpStatus.OK);
    expect(answer.json()).toStrictEqual({ success: true });
    expect(codes.filter((message) => message.email === email)).toHaveLength(0);
  });

  it('sends a code to an account’s own address, with no invitation', async () => {
    const email = newAddress();
    await accounts.signIn({ email });
    await requestCode(email);
    expect(codes.findLast((message) => message.email === email)).toMatchObject({
      purpose: 'sign-in',
    });
  });

  it('refuses a wrong code', async () => {
    const email = newAddress();
    const invitation = await holdInvitation();
    await requestCode(email, invitation);
    const refused = await app.inject({
      body: { email, otp: '00000000' },
      headers: { cookie: invitation, origin: webOrigin },
      method: 'POST',
      url: '/auth/sign-in/email-otp',
    });
    expect(refused.statusCode).toBe(HttpStatus.BAD_REQUEST);
    expect(
      cookieFrom(refused.headers['set-cookie'], accounts.auth.cookieName),
    ).toBeUndefined();
  });

  it('spends an invitation on one account', async () => {
    const invitation = await holdInvitation();
    const [first, second] = [newAddress(), newAddress()];
    await requestCode(first, invitation);
    const firstCode = codes.findLast((message) => message.email === first);
    const signedIn = await app.inject({
      body: { email: first, otp: firstCode?.code ?? '' },
      headers: { cookie: invitation, origin: webOrigin },
      method: 'POST',
      url: '/auth/sign-in/email-otp',
    });
    expect(signedIn.statusCode).toBe(HttpStatus.OK);
    const again = await requestCode(second, invitation);
    expect(again.statusCode).toBe(HttpStatus.OK);
    expect(codes.filter((message) => message.email === second)).toHaveLength(0);
  });
});

describe('requests for a code', () => {
  it('are refused without an address', async () => {
    const answer = await app.inject({
      body: { type: 'sign-in' },
      headers: { origin: webOrigin },
      method: 'POST',
      url: '/auth/email-otp/send-verification-otp',
    });
    expect(answer.statusCode).toBe(HttpStatus.BAD_REQUEST);
  });
});

describe('signing out', () => {
  it('ends the session at once', async () => {
    const { cookie } = await accounts.signIn();
    const out = await app.inject({
      headers: { cookie, origin: webOrigin },
      method: 'POST',
      url: '/auth/sign-out',
    });
    expect(out.statusCode).toBe(HttpStatus.OK);
    const after = await app.inject({
      headers: { cookie },
      method: 'GET',
      url: '/v1/account',
    });
    expect(after.statusCode).toBe(HttpStatus.UNAUTHORIZED);
  });
});

describe('changing the address', () => {
  it('takes a code sent to the new address', async () => {
    const { cookie } = await accounts.signIn();
    const newEmail = newAddress();
    const requested = await app.inject({
      body: { newEmail },
      headers: { cookie, origin: webOrigin },
      method: 'POST',
      url: '/auth/email-otp/request-email-change',
    });
    expect(requested.statusCode).toBe(HttpStatus.OK);
    const message = codes.findLast(({ email }) => email === newEmail);
    expect(message?.purpose).toBe('change-email');
    const changed = await app.inject({
      body: { newEmail, otp: message?.code ?? '' },
      headers: { cookie, origin: webOrigin },
      method: 'POST',
      url: '/auth/email-otp/change-email',
    });
    expect(changed.statusCode).toBe(HttpStatus.OK);
    const account = await app.inject({
      headers: { cookie },
      method: 'GET',
      url: '/v1/account',
    });
    expect(account.json()).toMatchObject({ email: newEmail });
  });
});

describe('open signups', () => {
  it('make an account for anyone with a code, as a contributor', async () => {
    await using open = await buildAppWithAccounts({
      database,
      graph,
      signups: 'open',
    });
    const email = newAddress();
    await open.app.inject({
      body: { email, type: 'sign-in' },
      headers: { origin: webOrigin },
      method: 'POST',
      url: '/auth/email-otp/send-verification-otp',
    });
    const signedIn = await open.app.inject({
      body: {
        email,
        otp: open.codes.findLast((message) => message.email === email)?.code,
      },
      headers: { origin: webOrigin },
      method: 'POST',
      url: '/auth/sign-in/email-otp',
    });
    const cookie = cookieFrom(
      signedIn.headers['set-cookie'],
      open.auth.cookieName,
    );
    const account = await open.app.inject({
      headers: { cookie: cookie ?? '' },
      method: 'GET',
      url: '/v1/account',
    });
    expect(account.json()).toMatchObject({ email, role: 'contributor' });
  });
});

describe('an invitation spent while someone signs up with it', () => {
  it('makes no account', async () => {
    const store = invitationStore(database);
    await using raced = await buildAppWithAccounts({
      database,
      graph,
      invitations: {
        ...store,
        // Another sign-up spends it first, after Better Auth has checked it.
        claim: async (token) => {
          await store.claim(token);
          return await store.claim(token);
        },
      },
    });
    await expect(raced.signIn()).rejects.toThrow(/invitation_required/v);
  });
});

describe('the session cookie', () => {
  it('belongs to the API’s host alone over HTTP, without Secure', async () => {
    const email = newAddress();
    const invitation = await holdInvitation();
    await requestCode(email, invitation);
    const code = codes.findLast((message) => message.email === email)?.code;
    const signedIn = await app.inject({
      body: { email, otp: code ?? '' },
      headers: { cookie: invitation, origin: webOrigin },
      method: 'POST',
      url: '/auth/sign-in/email-otp',
    });
    const session = [signedIn.headers['set-cookie'] ?? []]
      .flat()
      .map(String)
      .find((cookie) => cookie.startsWith('dubbddb.session='));
    expect(session).toMatch(/; Path=\/(?:;|$)/v);
    expect(session).toMatch(/; HttpOnly(?:;|$)/v);
    expect(session).toMatch(/; SameSite=Lax(?:;|$)/v);
    expect(session).not.toMatch(/; Domain=/v);
    expect(session).not.toMatch(/; Secure(?:;|$)/v);
  });
});

describe('the code’s email', () => {
  it('reaches the address through SMTP, with the code', async () => {
    await using mailer = createMailer({
      from: 'dubbddb <no-reply@dubbddb.test>',
      host: mailpit.smtp.host,
      port: mailpit.smtp.port,
    });
    const failures: unknown[] = [];
    const send = sendCodesBy(mailer, (error) => {
      failures.push(error);
    });
    const email = newAddress();
    send({ code: '12345678', email, purpose: 'sign-in' });
    await expect
      .poll(async () => await latestMessageTo(mailpit, email))
      .toContain('12345678');
    expect(failures).toHaveLength(0);
  });
});

describe('a 401 from Better Auth', () => {
  it('carries the session cookie’s challenge', async () => {
    const answer = await app.inject({
      method: 'GET',
      url: '/auth/list-accounts',
    });
    expect(answer.statusCode).toBe(HttpStatus.UNAUTHORIZED);
    expect(answer.headers['www-authenticate']).toBe(
      `Cookie realm="dubbddb", cookie-name="${accounts.auth.cookieName}"`,
    );
  });
});

describe('a served route of Better Auth’s, with another method', () => {
  it('answers 405, with the one it takes', async () => {
    const answer = await app.inject({ method: 'GET', url: '/auth/sign-out' });
    expect(answer.statusCode).toBe(HttpStatus.METHOD_NOT_ALLOWED);
    expect(answer.headers.allow).toBe('POST, OPTIONS');
  });
});

describe('Better Auth’s other routes', () => {
  it.each([
    ['POST', '/auth/sign-up/email'],
    ['POST', '/auth/sign-in/email'],
    ['GET', '/auth/admin/list-users'],
    ['POST', '/auth/email-otp/reset-password'],
    ['GET', '/auth/list-sessions'],
  ] as const)('answers %s %s with 404', async (method, url) => {
    const answer = await app.inject({
      headers: { origin: webOrigin },
      method,
      url,
    });
    expect(answer.statusCode).toBe(HttpStatus.NOT_FOUND);
  });
});
