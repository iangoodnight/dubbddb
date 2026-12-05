import type { Database } from '@dubbddb/db';
import type { Kysely } from 'kysely';
import type { Driver } from 'neo4j-driver';

import {
  type HealthReport,
  healthReportSchema,
  HttpStatus,
  problemSchema,
} from '@dubbddb/contracts';
import { sql } from 'kysely';
import { setTimeout as delay } from 'node:timers/promises';

import type { App } from './app.ts';

import { jsonMediaType, jsonResponse, problemResponse } from './openapi.ts';
import { problemMediaType } from './problems.ts';

/**
What the health check reports on.
*/
export interface HealthOptions {
  /**
  How long each database has to answer, in milliseconds, before the check
  counts it as down.
  */
  readonly answerWithin: number;
  readonly commit?: string | undefined;
  readonly database: Kysely<Database>;
  readonly graph: Driver;
  readonly version: string;
}

/**
Adds `GET /health`, which reports the build and whether each database answers:
200 when both do, and 503 otherwise. Monitors poll it, so it's exempt from rate
limiting, never cached, and logged only when a database is down.
*/
export function healthRoute(
  app: App,
  { answerWithin, commit, database, graph, version }: HealthOptions,
): void {
  /**
  Runs `query`, and says whether it answered within `answerWithin`.
  */
  async function check(query: () => Promise<unknown>): Promise<'down' | 'up'> {
    const timer = new AbortController();
    try {
      await Promise.race([query(), timeout(answerWithin, timer.signal)]);
      return 'up';
    } catch {
      return 'down';
    } finally {
      timer.abort();
    }
  }

  app.get(
    '/health',
    {
      config: { cacheControl: 'no-store', rateLimit: false },
      logLevel: 'warn',
      schema: {
        description:
          "Reports the running build, and whether each database answers. Monitors poll it, so it isn't rate limited, and it's never cached.",
        operationId: 'getHealth',
        response: {
          default: problemResponse,
          [HttpStatus.OK]: jsonResponse(
            'Both databases answer.',
            healthReportSchema,
          ),
          [HttpStatus.SERVICE_UNAVAILABLE]: {
            content: {
              [jsonMediaType]: { schema: healthReportSchema },
              [problemMediaType]: { schema: problemSchema },
            },
            description:
              'A database is down, and the report says which. While the API sheds load, problem details instead.',
          },
        },
        summary: "Report the API's health",
        tags: ['health'],
      },
    },
    async (request, reply) => {
      const [postgres, neo4j] = await Promise.all([
        check(async () => sql`select 1`.execute(database)),
        check(async () => askGraph(graph)),
      ]);
      const isOk = postgres === 'up' && neo4j === 'up';
      if (!isOk) {
        request.log.warn({ neo4j, postgres }, 'A database is down.');
      }
      const report: HealthReport = {
        ...(commit !== undefined && { commit }),
        databases: { neo4j, postgres },
        status: isOk ? 'ok' : 'unavailable',
        version,
      };
      return reply
        .code(isOk ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
        .send(report);
    },
  );
}

/**
Runs a trivial query on Neo4j. It runs as an auto-commit query, which the
driver doesn't retry, so an unreachable Neo4j fails at once instead of after
the driver's retries.
*/
async function askGraph(graph: Driver): Promise<void> {
  const session = graph.session();
  try {
    await session.run('return 1');
  } finally {
    await session.close();
  }
}

/**
Fails once `milliseconds` have passed, unless `signal` cancels it first.
*/
async function timeout(
  milliseconds: number,
  signal: AbortSignal,
): Promise<never> {
  await delay(milliseconds, undefined, { signal });
  throw new Error(`No answer within ${String(milliseconds)} ms.`);
}
