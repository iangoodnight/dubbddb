import type { AccountSummary, Role } from '@dubbddb/contracts';
import {
  accountListSchema,
  accountSummarySchema,
  HttpStatus,
  pageQuerySchema,
  roleChangeSchema,
  suspensionSchema,
} from '@dubbddb/contracts';
import type { Database, Kysely } from '@dubbddb/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';

import { accountOf } from './access.ts';
import type { App } from './app.ts';
import { hasPermission, rankOf } from './lib/auth/access.ts';
import { pagedList } from './lists.ts';
import { jsonResponse, problemResponse, problemResponses } from './openapi.ts';
import { checkPreconditions } from './preconditions.ts';
import { ProblemError } from './problems.ts';

/**
 * The roles a moderator may grant and take away: whether an account's edits
 * wait for review (ADR 0016).
 */
const moderatedRoles: ReadonlySet<Role> = new Set(['contributor', 'trusted']);

const accountParameters = z.strictObject({
  id: z.uuid().meta({
    description: "The account's id.",
    examples: ['0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a1d'],
  }),
});

/**
 * Adds the moderators' routes for accounts: listing them, changing a role, and
 * suspending one or ending its suspension (ADR 0016). Moderators grant and take
 * away trusted, and admins grant any role. An account acts only on accounts
 * whose role is below its own, and never on itself.
 */
export function accountsRoutes(
  app: App,
  { database }: { readonly database: Kysely<Database> },
): void {
  app.get(
    '/v1/accounts',
    {
      config: {
        access: { permission: { account: ['list'] } },
        cacheControl: 'no-store',
      },
      schema: {
        description: 'Lists the accounts, newest first, a page at a time.',
        operationId: 'listAccounts',
        querystring: pageQuerySchema,
        response: {
          [HttpStatus.OK]: jsonResponse(
            'A page of the accounts.',
            accountListSchema,
          ),
          ...problemResponses,
        },
        summary: 'List the accounts',
        tags: ['accounts'],
      },
    },
    async (request) => {
      const { limit, offset } = request.query;
      const [rows, { count }] = await Promise.all([
        database
          .selectFrom('user')
          .select(['banned', 'createdAt', 'id', 'publicName', 'role'])
          .orderBy('createdAt', 'desc')
          // Accounts made at the same moment keep one order across pages.
          .orderBy('id', 'desc')
          .limit(limit)
          .offset(offset)
          .execute(),
        database
          .selectFrom('user')
          .select(({ fn }) => fn.countAll().as('count'))
          .executeTakeFirstOrThrow(),
      ]);
      return pagedList(
        rows.map((row) =>
          summaryOf({ ...row, publicName: row.publicName ?? undefined }),
        ),
        {
          count: Number(count),
          limit,
          offset,
          path: '/v1/accounts',
        },
      );
    },
  );

  app.put(
    '/v1/accounts/:id/role',
    {
      config: { access: { permission: { account: ['grant-trusted'] } } },
      schema: {
        body: roleChangeSchema,
        description:
          'Changes an account’s role. Moderators move accounts between contributor and trusted; admins grant any role.',
        operationId: 'changeRole',
        params: accountParameters,
        response: {
          [HttpStatus.NOT_FOUND]: problemResponse('No account has that id.'),
          [HttpStatus.OK]: jsonResponse('The account.', accountSummarySchema),
          ...problemResponses,
        },
        summary: 'Change a role',
        tags: ['accounts'],
      },
    },
    async (request) =>
      await database.transaction().execute(async (transaction) => {
        const target = await targetOf(transaction, request, request.params.id);
        const { role } = request.body;
        const isModerated =
          moderatedRoles.has(role) && moderatedRoles.has(target.role);
        if (
          !isModerated &&
          !hasPermission(accountOf(request).role, { account: ['grant-any'] })
        ) {
          throw new ProblemError(
            'forbidden',
            'Only an admin grants or takes away moderator and admin.',
          );
        }
        await checkPreconditions(request, { exists: true });
        await transaction
          .updateTable('user')
          .set({ role, updatedAt: new Date() })
          .where('id', '=', target.id)
          .execute();
        return { ...target, role };
      }),
  );

  app.put(
    '/v1/accounts/:id/suspension',
    {
      config: { access: { permission: { account: ['suspend'] } } },
      schema: {
        body: suspensionSchema,
        description:
          'Suspends an account whose role is below the caller’s: it can’t sign in, and its sessions end at once.',
        operationId: 'suspendAccount',
        params: accountParameters,
        response: {
          [HttpStatus.CREATED]: jsonResponse(
            'The account, which this suspends.',
            accountSummarySchema,
          ),
          [HttpStatus.NOT_FOUND]: problemResponse('No account has that id.'),
          [HttpStatus.OK]: jsonResponse(
            'The account, which was suspended already, and keeps this reason.',
            accountSummarySchema,
          ),
          ...problemResponses,
        },
        summary: 'Suspend an account',
        tags: ['accounts'],
      },
    },
    async (request, reply) => {
      const target = await database
        .transaction()
        .execute(async (transaction) => {
          const account = await targetOf(
            transaction,
            request,
            request.params.id,
          );
          await checkPreconditions(request, { exists: account.isSuspended });
          await transaction
            .updateTable('user')
            .set({
              banned: true,
              banReason: request.body.reason,
              updatedAt: new Date(),
            })
            .where('id', '=', account.id)
            .execute();
          await transaction
            .deleteFrom('session')
            .where('userId', '=', account.id)
            .execute();
          return account;
        });
      // A suspension is made, or its reason replaced (RFC 9110, 9.3.4).
      return await reply
        .code(target.isSuspended ? HttpStatus.OK : HttpStatus.CREATED)
        .send({ ...target, isSuspended: true });
    },
  );

  app.delete(
    '/v1/accounts/:id/suspension',
    {
      config: { access: { permission: { account: ['suspend'] } } },
      schema: {
        description:
          'Ends an account’s suspension, so it can sign in again. Its reason stays on record.',
        operationId: 'unsuspendAccount',
        params: accountParameters,
        response: {
          [HttpStatus.NOT_FOUND]: problemResponse(
            'No account has that id, or it isn’t suspended.',
          ),
          [HttpStatus.OK]: jsonResponse('The account.', accountSummarySchema),
          ...problemResponses,
        },
        summary: 'End a suspension',
        tags: ['accounts'],
      },
    },
    async (request) =>
      await database.transaction().execute(async (transaction) => {
        const target = await targetOf(transaction, request, request.params.id);
        if (!target.isSuspended) {
          throw new ProblemError('not_found', 'The account isn’t suspended.');
        }
        await checkPreconditions(request, { exists: true });
        await transaction
          .updateTable('user')
          .set({ banned: false, updatedAt: new Date() })
          .where('id', '=', target.id)
          .execute();
        return { ...target, isSuspended: false };
      }),
  );
}

/** An account as moderators see it, from its row. */
function summaryOf(row: {
  readonly banned: boolean;
  readonly createdAt: Date;
  readonly id: string;
  readonly publicName: string | undefined;
  readonly role: Role;
}): AccountSummary {
  return {
    createdAt: row.createdAt.toISOString(),
    id: row.id,
    isSuspended: row.banned,
    ...(row.publicName !== undefined && { publicName: row.publicName }),
    role: row.role,
  };
}

/**
 * The account a moderator's request acts on, once the request may act on it: it
 * exists, it isn't the moderator's own, and its role is below the moderator's.
 * Otherwise throws the problem. The account stays locked until `transaction`
 * ends, so all of this is still true when the request acts.
 */
async function targetOf(
  transaction: Kysely<Database>,
  request: FastifyRequest,
  id: string,
): Promise<AccountSummary> {
  const actor = accountOf(request);
  const row = await transaction
    .selectFrom('user')
    .select(['banned', 'createdAt', 'id', 'publicName', 'role'])
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (row === undefined) {
    throw new ProblemError('not_found', 'No account has that id.');
  }
  if (row.id === actor.accountId || rankOf(row.role) >= rankOf(actor.role)) {
    throw new ProblemError(
      'forbidden',
      'An account acts only on accounts whose role is below its own.',
    );
  }
  return summaryOf({ ...row, publicName: row.publicName ?? undefined });
}
