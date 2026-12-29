import type { Account, Session } from '@dubbddb/contracts';
import {
  accountPatchSchema,
  accountSchema,
  contributionLicense,
  HttpStatus,
  licenseAgreementSchema,
  sessionListSchema,
} from '@dubbddb/contracts';
import type { Database, Kysely } from '@dubbddb/db';
import { z } from 'zod';

import { accountOf } from './access.ts';
import type { App } from './app.ts';
import { wholeList } from './lists.ts';
import {
  emptyResponse,
  jsonResponse,
  problemResponse,
  problemResponses,
  sendNoContent,
} from './openapi.ts';
import { checkPreconditions, tagOfRead } from './preconditions.ts';
import { ProblemError, sendProblem } from './problems.ts';

/** The Postgres error code for a unique constraint's violation. */
const uniqueViolation = '23505';

const sessionParameters = z.strictObject({
  id: z.uuid().meta({
    description: "The session's id.",
    examples: ['0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a1d'],
  }),
});

/**
 * Adds the routes of the signed-in account: reading it, choosing its public
 * name, agreeing to the contribution license, and listing and ending its
 * sessions (ADR 0016, ADR 0017). Every answer depends on the session, so none
 * is stored.
 */
export function accountRoutes(
  app: App,
  { database }: { readonly database: Kysely<Database> },
): void {
  app.get(
    '/v1/account',
    {
      config: { access: 'signed-in', cacheControl: 'no-store' },
      schema: {
        description: 'Reads the signed-in account.',
        operationId: 'getAccount',
        response: {
          [HttpStatus.OK]: jsonResponse('The account.', accountSchema),
          ...problemResponses,
        },
        summary: 'Read the account',
        tags: ['accounts'],
      },
    },
    async (request) =>
      await readAccount(database, accountOf(request).accountId),
  );

  app.patch(
    '/v1/account',
    {
      config: { access: 'signed-in' },
      schema: {
        body: accountPatchSchema,
        description:
          'Changes the signed-in account’s public name, which its edits show. Names are unique whatever their case.',
        operationId: 'updateAccount',
        response: {
          [HttpStatus.CONFLICT]: problemResponse(
            'Another account has that public name.',
          ),
          [HttpStatus.OK]: jsonResponse('The account.', accountSchema),
          [HttpStatus.UNPROCESSABLE_CONTENT]: problemResponse(
            'The public name is outside the rules, or the patch can’t apply: it isn’t an object, names a member the account doesn’t have, or clears the public name.',
          ),
          ...problemResponses,
        },
        summary: 'Change the account',
        tags: ['accounts'],
      },
    },
    async (request, reply) => {
      const { accountId } = accountOf(request);
      const { publicName } = request.body;
      try {
        return await database.transaction().execute(async (transaction) => {
          await lockAccount(transaction, accountId);
          await checkPreconditions(request, {
            exists: true,
            readTag: async () =>
              await tagOfRead(
                request,
                accountSchema,
                await readAccount(transaction, accountId),
              ),
          });
          // An empty patch changes nothing.
          if (publicName !== undefined) {
            await transaction
              .updateTable('user')
              .set({ publicName, updatedAt: new Date() })
              .where('id', '=', accountId)
              .execute();
          }
          return await readAccount(transaction, accountId);
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          return await sendProblem(
            reply,
            'public_name_taken',
            'Another account has that public name.',
          );
        }
        throw error;
      }
    },
  );

  app.put(
    '/v1/account/license',
    {
      config: { access: 'signed-in' },
      schema: {
        body: licenseAgreementSchema,
        description:
          'Records that the signed-in account agrees to the contribution license in force, CC0 1.0, before its first edit (ADR 0015). An earlier agreement keeps its date.',
        operationId: 'agreeToLicense',
        response: {
          [HttpStatus.CREATED]: jsonResponse(
            'The account, which agrees to the license for the first time.',
            accountSchema,
          ),
          [HttpStatus.OK]: jsonResponse(
            'The account, which had agreed before: to this license, whose date stays, or to an earlier one, which this replaces.',
            accountSchema,
          ),
          ...problemResponses,
        },
        summary: 'Agree to the license',
        tags: ['accounts'],
      },
    },
    async (request, reply) => {
      const { accountId } = accountOf(request);
      const isFirst = await database
        .transaction()
        .execute(async (transaction) => {
          const { license } = await lockAccount(transaction, accountId);
          await checkPreconditions(request, { exists: license !== null });
          if (license !== contributionLicense) {
            const now = new Date();
            await transaction
              .updateTable('user')
              .set({
                license: contributionLicense,
                licenseAgreedAt: now,
                updatedAt: now,
              })
              .where('id', '=', accountId)
              .execute();
          }
          return license === null;
        });
      // The first agreement makes the target; a later one finds it there
      // (RFC 9110, 9.3.4).
      return await reply
        .code(isFirst ? HttpStatus.CREATED : HttpStatus.OK)
        .send(await readAccount(database, accountId));
    },
  );

  app.get(
    '/v1/account/sessions',
    {
      config: { access: 'signed-in', cacheControl: 'no-store' },
      schema: {
        description:
          'Lists the signed-in account’s sessions, newest first, with the browser and address each began from (ADR 0016).',
        operationId: 'listSessions',
        response: {
          [HttpStatus.OK]: jsonResponse('The sessions.', sessionListSchema),
          ...problemResponses,
        },
        summary: 'List the sessions',
        tags: ['accounts'],
      },
    },
    async (request) => {
      const { accountId, sessionId } = accountOf(request);
      const rows = await database
        .selectFrom('session')
        .select(['createdAt', 'expiresAt', 'id', 'ipAddress', 'userAgent'])
        .where('userId', '=', accountId)
        .where('expiresAt', '>', new Date())
        .orderBy('createdAt', 'desc')
        .execute();
      return wholeList(
        rows.map((row): Session => ({
          createdAt: row.createdAt.toISOString(),
          expiresAt: row.expiresAt.toISOString(),
          id: row.id,
          ...(row.ipAddress !== null && { ipAddress: row.ipAddress }),
          isCurrent: row.id === sessionId,
          ...(row.userAgent !== null && { userAgent: row.userAgent }),
        })),
      );
    },
  );

  app.delete(
    '/v1/sessions/:id',
    {
      config: { access: 'signed-in' },
      schema: {
        description:
          'Ends one of the signed-in account’s sessions, at once. Ending the current one signs out.',
        operationId: 'endSession',
        params: sessionParameters,
        response: {
          [HttpStatus.NO_CONTENT]: emptyResponse('The session has ended.'),
          [HttpStatus.NOT_FOUND]: problemResponse(
            'The account has no session with that id.',
          ),
          ...problemResponses,
        },
        summary: 'End a session',
        tags: ['accounts'],
      },
    },
    async (request, reply) => {
      await database.transaction().execute(async (transaction) => {
        const session = await transaction
          .selectFrom('session')
          .select('id')
          .where('id', '=', request.params.id)
          .where('userId', '=', accountOf(request).accountId)
          .forUpdate()
          .executeTakeFirst();
        if (session === undefined) {
          throw new ProblemError(
            'not_found',
            'The account has no session with that id.',
          );
        }
        await checkPreconditions(request, { exists: true });
        await transaction
          .deleteFrom('session')
          .where('id', '=', session.id)
          .execute();
      });
      return await sendNoContent(reply);
    },
  );
}

/**
 * Whether `error` is Postgres refusing a write that would duplicate a unique
 * value, such as a public name.
 */
function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Error && 'code' in error && error.code === uniqueViolation
  );
}

/**
 * Locks an account until `transaction` ends, so that what a write reads of it
 * stays true while the write acts. Returns the license that it agreed to, if
 * any.
 */
async function lockAccount(transaction: Kysely<Database>, accountId: string) {
  return await transaction
    .selectFrom('user')
    .select('license')
    .where('id', '=', accountId)
    .forUpdate()
    .executeTakeFirstOrThrow();
}

/** The signed-in account, as `GET /v1/account` answers. */
async function readAccount(
  database: Kysely<Database>,
  accountId: string,
): Promise<Account> {
  const row = await database
    .selectFrom('user')
    .select(['email', 'id', 'licenseAgreedAt', 'publicName', 'role'])
    .where('id', '=', accountId)
    .executeTakeFirstOrThrow();
  return {
    email: row.email,
    id: row.id,
    ...(row.licenseAgreedAt !== null && {
      licenseAgreedAt: row.licenseAgreedAt.toISOString(),
    }),
    ...(row.publicName !== null && { publicName: row.publicName }),
    role: row.role,
  };
}
