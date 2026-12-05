import type { Database } from '@dubbddb/db';
import type { Kysely } from 'kysely';
import type { Driver } from 'neo4j-driver';

import { type HealthReport, healthReportSchema } from '@dubbddb/contracts';
import { sql } from 'kysely';
import { setTimeout as delay } from 'node:timers/promises';

import type { App } from './app.ts';

/**
What the health check reports on.
*/
export interface HealthOptions {
  readonly commit?: string | undefined;
  readonly database: Kysely<Database>;
  readonly graph: Driver;
  readonly version: string;
}

/**
How long a database has to answer before the check counts it as down.
*/
const answerWithin = 2000;

/**
Adds `GET /health`, which reports the build and whether each database answers:
200 when both do, and 503 otherwise. Monitors poll it, so it's exempt from rate
limiting, never cached, and logged only when a database is down.
*/
export function healthRoute(
  app: App,
  { commit, database, graph, version }: HealthOptions,
): void {
  app.get(
    '/health',
    {
      config: { rateLimit: false },
      logLevel: 'warn',
      schema: {
        response: { 200: healthReportSchema, 503: healthReportSchema },
      },
    },
    async (request, reply) => {
      const [postgres, neo4j] = await Promise.all([
        check(async () => sql`select 1`.execute(database)),
        check(async () => graph.executeQuery('return 1')),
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
        .code(isOk ? 200 : 503)
        .header('cache-control', 'no-store')
        .send(report);
    },
  );
}

/**
Runs `query`, and says whether it answered in time.
*/
async function check(query: () => Promise<unknown>): Promise<'down' | 'up'> {
  const timer = new AbortController();
  try {
    await Promise.race([query(), timeout(timer.signal)]);
    return 'up';
  } catch {
    return 'down';
  } finally {
    timer.abort();
  }
}

/**
Fails once `answerWithin` has passed, unless `signal` cancels it first.
*/
async function timeout(signal: AbortSignal): Promise<never> {
  await delay(answerWithin, undefined, { signal });
  throw new Error(`No answer within ${String(answerWithin)} ms.`);
}
