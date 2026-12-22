// Runs the API with the settings in its environment: it connects to both
// databases and serves HTTP until it gets SIGINT or SIGTERM, then finishes the
// requests in flight and closes its connections. Run it with `pnpm api:dev`
// from the repository root, which reads `.env` and restarts on changes.
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';

import packageJson from '../package.json' with { type: 'json' };

import { buildApp } from './app.ts';
import type { Settings } from './environment.ts';
import { parseEnvironment } from './environment.ts';
import {
  releaseName,
  startMonitoring,
  stopMonitoring,
} from './lib/monitoring/monitoring.ts';
import { closeOnExit } from './lib/shutdown/shutdown.ts';

/** How long the API waits for requests in flight before it exits anyway. */
const closeWithin = 10_000;

async function start(settings: Settings): Promise<void> {
  // Before the app is built, so Sentry's Fastify integration attaches to it.
  startMonitoring({
    ...settings.monitoring,
    release: releaseName(packageJson.version, settings.commit),
  });
  const database = createDatabase(settings.databaseUrl, {
    maxConnections: settings.databasePoolSize,
  });
  const graph = createGraph(settings.graph);
  const app = await buildApp({
    commit: settings.commit,
    corsOrigins: settings.corsOrigins,
    database,
    graph,
    logLevel: settings.logLevel,
    noindex: settings.noindex,
    readers: settings.readers,
    version: packageJson.version,
  });
  const close = async (): Promise<void> => {
    await app.close();
    await Promise.all([database.destroy(), graph.close(), stopMonitoring()]);
  };
  try {
    await app.listen({ host: settings.host, port: settings.port });
  } catch (error) {
    await close();
    throw error;
  }
  closeOnExit({ delay: closeWithin, logger: app.log }, async (error) => {
    if (error !== undefined) {
      app.log.error({ err: error }, 'Closing after an uncaught error.');
    }
    await close();
  });
}

try {
  await start(parseEnvironment(process.env));
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
