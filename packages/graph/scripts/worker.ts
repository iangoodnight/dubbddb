// Runs the graph worker: it applies the graph's schema, then projects catalog
// writes from DATABASE_URL into the Neo4j at NEO4J_URI until it gets SIGINT or
// SIGTERM. With `--once`, it projects what is already queued and exits. Run it
// with `pnpm graph:worker` from the repository root, which reads `.env`.
import { createDatabase } from '@dubbddb/db';
import { run } from 'graphile-worker';

import { createGraph } from '../src/driver.ts';
import { applySchema } from '../src/schema.ts';
import { graphTasks, runGraphJobs } from '../src/worker.ts';

const settings = {
  DATABASE_URL: process.env['DATABASE_URL'],
  NEO4J_PASSWORD: process.env['NEO4J_PASSWORD'],
  NEO4J_URI: process.env['NEO4J_URI'],
  NEO4J_USERNAME: process.env['NEO4J_USERNAME'],
};
const missing = Object.entries(settings)
  .filter(([, value]) => value === undefined || value === '')
  .map(([name]) => name);

if (missing.length > 0) {
  process.stderr.write(
    `${missing.join(', ')} not set. Copy .env.example to .env, or set them in the environment.\n`,
  );
  process.exitCode = 1;
} else {
  const connectionString = settings.DATABASE_URL ?? '';
  const database = createDatabase(connectionString);
  const graph = createGraph({
    password: settings.NEO4J_PASSWORD ?? '',
    url: settings.NEO4J_URI ?? '',
    username: settings.NEO4J_USERNAME ?? '',
  });
  try {
    await applySchema(graph);
    if (process.argv.includes('--once')) {
      await runGraphJobs({ connectionString, database, graph });
    } else {
      // The graph queue already runs one job at a time; one slot keeps this
      // worker from holding connections it can't use.
      const runner = await run({
        concurrency: 1,
        connectionString,
        // No scheduled jobs, which also keeps it from looking for a crontab file.
        parsedCronItems: [],
        taskList: graphTasks(database, graph),
      });
      await runner.promise;
    }
  } finally {
    await graph.close();
    await database.destroy();
  }
}
