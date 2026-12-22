// Runs the graph worker with the API's settings: it applies the graph's schema,
// then projects catalog writes from DATABASE_URL into the Neo4j at NEO4J_URI
// until it gets SIGINT or SIGTERM, reporting failed jobs to Sentry when
// SENTRY_DSN is set (ADR 0020). Every minute while it runs, it also deletes
// what accounts no longer need, such as expired sessions (ADR 0016). With
// `--once`, it projects what is already queued and exits. Run it with
// `pnpm graph:worker` from the repository root, which reads `.env`.
import { createDatabase } from '@dubbddb/db';
import {
  applySchema,
  createGraph,
  runGraphJobs,
  startGraphWorker,
} from '@dubbddb/graph';
import { inspect } from 'node:util';

import packageJson from '../package.json' with { type: 'json' };

import type { Settings } from './environment.ts';
import { parseEnvironment } from './environment.ts';
import { reportGraphJobFailure } from './graph-failures.ts';
import { sweepExpired, sweepInterval } from './lib/auth/sweep.ts';
import {
  releaseName,
  reportError,
  startMonitoring,
  stopMonitoring,
} from './lib/monitoring/monitoring.ts';

/**
 * Projects the queued jobs, and then each new one, until the worker is stopped;
 * with `--once`, only those already queued.
 *
 * A failure to start, such as a database that doesn't answer, isn't reported:
 * the API's `/health` fails with it, which the uptime check alerts on, and Fly
 * restarts the worker every few seconds, each time with another report. A
 * worker that stops once running, as when it can't record a job's result, is
 * reported.
 */
async function work(settings: Settings): Promise<void> {
  await using database = createDatabase(settings.databaseUrl);
  await using graph = createGraph(settings.graph);
  await applySchema(graph);
  const options = {
    connectionString: settings.databaseUrl,
    database,
    graph,
    onFailure: reportGraphJobFailure,
  };
  if (process.argv.includes('--once')) {
    await runGraphJobs(options);
    return;
  }
  const worker = await startGraphWorker(options);
  const sweeping = setInterval(() => {
    void sweepExpired(database).catch((error: unknown) => {
      reportError(error);
    });
  }, sweepInterval);
  try {
    await worker.promise;
  } catch (error) {
    reportError(error);
    throw error;
  } finally {
    clearInterval(sweeping);
  }
}

try {
  const settings = parseEnvironment(process.env);
  startMonitoring({
    ...settings.monitoring,
    release: releaseName(packageJson.version, settings.commit),
  });
  await work(settings);
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : inspect(error)}\n`,
  );
  process.exitCode = 1;
} finally {
  // Sends the reports still waiting.
  await stopMonitoring();
}
