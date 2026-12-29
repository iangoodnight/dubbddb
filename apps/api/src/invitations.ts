import type { Invitation, List, PageQuery } from '@dubbddb/contracts';
import {
  HttpStatus,
  invitationListSchema,
  invitationSchema,
  invitationTokenSchema,
  newInvitationSchema,
  pageQuerySchema,
} from '@dubbddb/contracts';
import type { Database, Kysely } from '@dubbddb/db';
import { lockTable } from '@dubbddb/db';
import type { FastifyRequest } from 'fastify';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';

import { accountOf } from './access.ts';
import type { App } from './app.ts';
import type { Role } from './lib/auth/access.ts';
import type { Auth, Invitations } from './lib/auth/auth.ts';
import { pagedList } from './lists.ts';
import {
  emptyResponse,
  jsonResponse,
  problemResponse,
  problemResponses,
  sendNoContent,
} from './openapi.ts';
import { checkPreconditions, tagOfRead } from './preconditions.ts';
import { ProblemError, sendProblem } from './problems.ts';

/** The page of a list that a `GET` without a query answers. */
const firstPage = pageQuerySchema.parse({});

/** How long an invitation works, in milliseconds: 14 days (ADR 0016). */
const invitationLifetime = 1_209_600_000;

/**
 * How many random bytes an invitation's token holds: 256 bits, more than anyone
 * could guess.
 */
const tokenBytes = 32;

/**
 * Makes an invitation that gives its account `role`, and returns it with its
 * token, which only this answer holds.
 */
export async function createInvitation(
  database: Kysely<Database>,
  options: {
    readonly createdBy?: string | undefined;
    readonly lifetime: number;
    readonly role: Role;
  },
): Promise<{
  readonly expiresAt: Date;
  readonly id: string;
  readonly token: string;
}> {
  const token = randomBytes(tokenBytes).toString('base64url');
  const expiresAt = new Date(Date.now() + options.lifetime);
  const { id } = await database
    .insertInto('invitation')
    .values({
      createdBy: options.createdBy,
      expiresAt,
      role: options.role,
      tokenHash: hashOf(token),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return { expiresAt, id, token };
}

/** The invitations, as Better Auth's checks read and spend them. */
export function invitationStore(database: Kysely<Database>): Invitations {
  const usable = (token: string) =>
    database
      .selectFrom('usableInvitation')
      .where('tokenHash', '=', hashOf(token));
  return {
    claim: async (token) => {
      const claimed = await database
        .updateTable('invitation')
        .set({ usedAt: new Date() })
        .where('id', 'in', usable(token).select('id'))
        .returning('role')
        .executeTakeFirst();
      return claimed?.role;
    },
    isValid: async (token) =>
      (await usable(token).select('id').executeTakeFirst()) !== undefined,
    recordUse: async (token, accountId) => {
      await database
        .updateTable('invitation')
        .set({ usedBy: accountId })
        .where('tokenHash', '=', hashOf(token))
        .execute();
    },
  };
}

/**
 * The SHA-256 of an invitation's token, in hexadecimal: all the database keeps
 * of it. The token is random enough that a hash without a key is safe.
 */
function hashOf(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

const invitationParameters = z.strictObject({
  id: z.uuid().meta({
    description: "The invitation's id.",
    examples: ['0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a1d'],
  }),
});

/**
 * Adds the invitation routes: `PUT /v1/invitation`, which lets this browser
 * bring an invitation to its first sign-in, and the moderators' routes that
 * make, list, read, and revoke them (ADR 0016).
 */
export function invitationRoutes(
  app: App,
  {
    auth,
    database,
  }: { readonly auth: Auth; readonly database: Kysely<Database> },
): void {
  app.put(
    '/v1/invitation',
    {
      config: { access: 'public' },
      schema: {
        body: invitationTokenSchema,
        description:
          'Brings an invitation to this browser’s first sign-in, by any method, as a cookie on the API’s host. The invitation’s link carries its token.',
        operationId: 'holdInvitation',
        response: {
          [HttpStatus.CREATED]: emptyResponse(
            'The browser, which held no invitation, holds this one for an hour.',
          ),
          [HttpStatus.NO_CONTENT]: emptyResponse(
            'The browser holds this invitation for an hour, in place of the one it held.',
          ),
          [HttpStatus.UNPROCESSABLE_CONTENT]: problemResponse(
            'The body fails its schema, or no usable invitation has that token: it was used, revoked, or has expired, or never existed.',
          ),
          ...problemResponses,
        },
        summary: 'Hold an invitation',
        tags: ['accounts'],
      },
    },
    async (request, reply) => {
      const { token } = request.body;
      if (!(await invitationStore(database).isValid(token))) {
        return await sendProblem(
          reply,
          'unusable_invitation',
          'No usable invitation has that token: it was used, revoked, or has expired, or never existed.',
        );
      }
      // The target is the invitation this browser holds, which the request
      // brings as a cookie, so nothing else can change it meanwhile.
      const hasInvitation = hasCookie(request, auth.invitationCookieName);
      await checkPreconditions(request, { exists: hasInvitation });
      // It's made if the browser held none, and replaced if it did (RFC 9110,
      // 9.3.4).
      return await sendNoContent(
        reply.header('set-cookie', auth.invitationCookie(token)),
        hasInvitation ? HttpStatus.NO_CONTENT : HttpStatus.CREATED,
      );
    },
  );

  app.get(
    '/v1/invitations',
    {
      config: {
        access: { permission: { invitation: ['list'] } },
        cacheControl: 'no-store',
      },
      schema: {
        description: 'Lists the invitations, newest first, a page at a time.',
        operationId: 'listInvitations',
        querystring: pageQuerySchema,
        response: {
          [HttpStatus.OK]: jsonResponse(
            'A page of the invitations.',
            invitationListSchema,
          ),
          ...problemResponses,
        },
        summary: 'List the invitations',
        tags: ['accounts'],
      },
    },
    async (request) => await readInvitations(database, request.query),
  );

  app.get(
    '/v1/invitations/:id',
    {
      config: {
        access: { permission: { invitation: ['list'] } },
        cacheControl: 'no-store',
      },
      schema: {
        description:
          'Reads an invitation, as the list shows it: usable, used, revoked, or expired.',
        operationId: 'getInvitation',
        params: invitationParameters,
        response: {
          [HttpStatus.NOT_FOUND]: problemResponse('No invitation has that id.'),
          [HttpStatus.OK]: jsonResponse('The invitation.', invitationSchema),
          ...problemResponses,
        },
        summary: 'Read an invitation',
        tags: ['accounts'],
      },
    },
    async (request, reply) => {
      const row = await invitationRows(database)
        .where('invitation.id', '=', request.params.id)
        .executeTakeFirst();
      return row === undefined
        ? await sendProblem(reply, 'not_found', 'No invitation has that id.')
        : invitationOf(row);
    },
  );

  app.post(
    '/v1/invitations',
    {
      config: { access: { permission: { invitation: ['create'] } } },
      schema: {
        description:
          'Makes an invitation for one contributor, which works once, for 14 days. Its token is in this answer only.',
        operationId: 'createInvitation',
        response: {
          [HttpStatus.CREATED]: jsonResponse(
            'The invitation, with its token.',
            newInvitationSchema,
          ),
          ...problemResponses,
        },
        summary: 'Make an invitation',
        tags: ['accounts'],
      },
    },
    async (request, reply) => {
      const { expiresAt, id, token } = await database
        .transaction()
        .execute(async (transaction) => {
          await checkPreconditions(request, {
            exists: true,
            readTag: async () => {
              // The list's tag stays true only while no other invitation is
              // made or changed.
              await lockTable(transaction, 'invitation');
              return await tagOfRead(
                request,
                invitationListSchema,
                await readInvitations(transaction, firstPage),
              );
            },
          });
          return await createInvitation(transaction, {
            createdBy: accountOf(request).accountId,
            lifetime: invitationLifetime,
            role: 'contributor',
          });
        });
      // Location names the invitation made (RFC 9110, 9.3.3).
      return await reply
        .code(HttpStatus.CREATED)
        .header('location', `/v1/invitations/${id}`)
        .send({ expiresAt: expiresAt.toISOString(), id, token });
    },
  );

  app.delete(
    '/v1/invitations/:id',
    {
      config: { access: { permission: { invitation: ['revoke'] } } },
      schema: {
        description: 'Revokes an invitation that hasn’t been used yet.',
        operationId: 'revokeInvitation',
        params: invitationParameters,
        response: {
          [HttpStatus.NO_CONTENT]: emptyResponse(
            'The invitation no longer works.',
          ),
          [HttpStatus.NOT_FOUND]: problemResponse(
            'No usable invitation has that id.',
          ),
          ...problemResponses,
        },
        summary: 'Revoke an invitation',
        tags: ['accounts'],
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      await database.transaction().execute(async (transaction) => {
        // Locks the invitation behind the view.
        const usable = await transaction
          .selectFrom('usableInvitation')
          .select('id')
          .where('id', '=', id)
          .forUpdate()
          .executeTakeFirst();
        if (usable === undefined) {
          throw new ProblemError(
            'not_found',
            'No usable invitation has that id.',
          );
        }
        await checkPreconditions(request, {
          exists: true,
          readTag: async () => {
            const row = await invitationRows(transaction)
              .where('invitation.id', '=', id)
              .executeTakeFirstOrThrow();
            return await tagOfRead(
              request,
              invitationSchema,
              invitationOf(row),
            );
          },
        });
        await transaction
          .updateTable('invitation')
          .set({ revokedAt: new Date() })
          .where('id', '=', id)
          .execute();
      });
      return await sendNoContent(reply);
    },
  );
}

/** Whether `request` brings a cookie named `name`. */
function hasCookie(request: FastifyRequest, name: string): boolean {
  return (request.headers.cookie ?? '')
    .split(';')
    .some((pair) => pair.trimStart().startsWith(`${name}=`));
}

/** An invitation as moderators see it, from its row. */
function invitationOf(
  row: Readonly<
    Awaited<
      ReturnType<ReturnType<typeof invitationRows>['executeTakeFirstOrThrow']>
    >
  >,
): Invitation {
  return {
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    id: row.id,
    ...(row.inviter !== null && { inviter: row.inviter }),
    ...(row.revokedAt !== null && { revokedAt: row.revokedAt.toISOString() }),
    role: row.role,
    ...(row.usedAt !== null && { usedAt: row.usedAt.toISOString() }),
  };
}

/** The invitations' rows, each with its inviter's public name. */
function invitationRows(database: Kysely<Database>) {
  return database
    .selectFrom('invitation')
    .leftJoin('user', 'user.id', 'invitation.createdBy')
    .select([
      'invitation.createdAt',
      'invitation.expiresAt',
      'invitation.id',
      'invitation.revokedAt',
      'invitation.role',
      'invitation.usedAt',
      'user.publicName as inviter',
    ]);
}

/**
 * A page of the invitations, newest first, as `GET /v1/invitations` answers.
 * The queries run one after the other, as a transaction needs.
 */
async function readInvitations(
  database: Kysely<Database>,
  { limit, offset }: PageQuery,
): Promise<List<Invitation>> {
  const rows = await invitationRows(database)
    .orderBy('invitation.createdAt', 'desc')
    // Invitations made at the same moment keep one order across pages.
    .orderBy('invitation.id', 'desc')
    .limit(limit)
    .offset(offset)
    .execute();
  const { count } = await database
    .selectFrom('invitation')
    .select(({ fn }) => fn.countAll().as('count'))
    .executeTakeFirstOrThrow();
  return pagedList(
    rows.map((row) => invitationOf(row)),
    { count: Number(count), limit, offset, path: '/v1/invitations' },
  );
}
