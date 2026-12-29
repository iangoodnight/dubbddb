import { createDatabase } from '@dubbddb/db';
import { startMailpit, startNeo4j, startPostgres } from '@dubbddb/testing';
import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import type { Server } from 'node:net';
import { createServer } from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const root = path.resolve(import.meta.dirname, '..');
const apiDirectory = path.join(root, 'apps/api');
const webDirectory = path.join(root, 'apps/web');

// The command-line entries of Vite, which builds the web app, and srvx, which
// serves the build, run with Node so that stopping one stops its process.
const fromWeb = createRequire(path.join(webDirectory, 'package.json'));
const vite = path.join(
  path.dirname(fromWeb.resolve('vite/package.json')),
  'bin/vite.js',
);
// srvx exports no package.json, so its bin is found from its CLI module.
const srvx = path.join(
  path.dirname(fromWeb.resolve('srvx/cli')),
  '../bin/srvx.mjs',
);

// How long a server may take to answer before the setup gives up, and how
// often it asks, in milliseconds.
const readyTimeout = 60_000;
const readyInterval = 250;

// How many random bytes each of the apps' secrets holds for a run.
const secretBytes = 32;

/**
 * Brings up what the end-to-end tests run against: Postgres and Neo4j in
 * Testcontainers, with the migrations, the fixtures, and the graph built from
 * them, and Mailpit, where the API's email goes; the API; and the web app's
 * production build, served by srvx as in production. Each step runs the same
 * script that a developer runs. The tests read the web app's address, the
 * API's, Mailpit's, and a person's id from the environment. Returns the
 * teardown.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const [postgres, neo4j, mailpit] = await Promise.all([
    startPostgres(),
    startNeo4j(),
    startMailpit(),
  ]);
  const processes: ChildProcess[] = [];
  const teardown = async (): Promise<void> => {
    for (const child of processes) {
      child.kill();
    }
    await Promise.all([postgres.stop(), neo4j.stop(), mailpit.stop()]);
  };
  try {
    const environment = {
      ...process.env,
      DATABASE_URL: postgres.getConnectionUri(),
      NEO4J_PASSWORD: neo4j.getPassword(),
      NEO4J_URI: neo4j.getBoltUri(),
      NEO4J_USERNAME: neo4j.getUsername(),
    };
    await run('scripts/fixtures.ts', {
      cwd: path.join(root, 'packages/db'),
      env: environment,
    });
    await run('scripts/migrate.ts', {
      cwd: path.join(root, 'packages/graph'),
      env: environment,
    });
    await run('scripts/rebuild.ts', {
      cwd: path.join(root, 'packages/graph'),
      env: environment,
    });

    const [apiPort, webPort] = await freePorts(['api', 'web'].length);
    const apiUrl = `http://127.0.0.1:${String(apiPort)}`;
    const webUrl = `http://127.0.0.1:${String(webPort)}`;
    // As in production, both apps take a reader's address from the header where
    // Fly.io's proxy puts it, and the web server passes it along to the API with
    // the secret (ADR 0019). A test that sends the header is a reader of its
    // own to the rate limit, and the tests that don't are all one reader.
    const readers = {
      CLIENT_ADDRESS_HEADER: 'fly-client-ip',
      READER_FORWARDING_SECRET: randomBytes(secretBytes).toString('base64'),
    };
    processes.push(
      start('src/server.ts', {
        cwd: apiDirectory,
        env: {
          ...environment,
          ...readers,
          API_URL: apiUrl,
          AUTH_SECRET: randomBytes(secretBytes).toString('base64'),
          CORS_ORIGINS: webUrl,
          HOST: '127.0.0.1',
          LOG_LEVEL: 'warn',
          MAIL_FROM: 'dubbddb <no-reply@dubbddb.test>',
          PORT: String(apiPort),
          SMTP_HOST: mailpit.smtp.host,
          SMTP_PORT: String(mailpit.smtp.port),
        },
      }),
    );
    await waitFor(`${apiUrl}/health`);

    // The build carries the API's address, so it's built for this run. srvx
    // serves it as the web app's `start` script does in production. It logs
    // every request on standard output, which the API here doesn't, so that
    // output is dropped.
    const webEnvironment = {
      ...process.env,
      ...readers,
      VITE_API_URL: apiUrl,
    };
    await run(vite, { cwd: webDirectory, env: webEnvironment }, 'build');
    processes.push(
      start(
        srvx,
        { cwd: webDirectory, env: webEnvironment, quiet: true },
        'serve',
        '--prod',
        '--entry',
        'dist/server/server.js',
        '--static',
        '../client',
        '--host',
        '127.0.0.1',
        '--port',
        String(webPort),
      ),
    );
    await waitFor(webUrl);

    await using database = createDatabase(environment.DATABASE_URL);
    const { id } = await database
      .selectFrom('person')
      .select('id')
      .where('name', '=', 'Wren Calloway')
      .executeTakeFirstOrThrow();
    process.env['E2E_API_URL'] = apiUrl;
    process.env['E2E_MAILPIT_URL'] = mailpit.url;
    process.env['E2E_PERSON_ID'] = id;
    process.env['E2E_WEB_URL'] = webUrl;
    return teardown;
  } catch (error) {
    await teardown();
    throw error;
  }
}

/** Ports that nothing is listening on, all different. */
async function freePorts(count: number): Promise<number[]> {
  const servers: Server[] = Array.from({ length: count }, () =>
    createServer().listen(0, '127.0.0.1'),
  );
  await Promise.all(
    servers.map(async (server) => {
      await once(server, 'listening');
    }),
  );
  const ports = servers.map((server) => {
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('A port was not assigned.');
    }
    return address.port;
  });
  await Promise.all(
    servers.map(async (server) => {
      server.close();
      await once(server, 'close');
    }),
  );
  return ports;
}

/**
 * Whether `url` answers with a success. A server that isn't listening yet
 * refuses the request, which counts as no.
 */
async function isAnswering(url: string): Promise<boolean> {
  try {
    const response = await fetch(url);
    return response.ok;
  } catch {
    return false;
  }
}

/** Runs `script` with Node to the end, and fails unless it succeeds. */
async function run(
  script: string,
  options: { readonly cwd: string; readonly env: Readonly<NodeJS.ProcessEnv> },
  ...scriptArguments: readonly string[]
): Promise<void> {
  const child = start(script, options, ...scriptArguments);
  // Rejects if the child can't start.
  await once(child, 'exit');
  if (child.exitCode !== 0) {
    throw new Error(
      `${[script, ...scriptArguments].join(' ')} failed with ${String(child.exitCode)}.`,
    );
  }
}

/**
 * Starts `script` with Node and leaves it running. A `quiet` script's standard
 * output is dropped, and its errors still show.
 */
function start(
  script: string,
  {
    quiet = false,
    ...options
  }: {
    readonly cwd: string;
    readonly env: Readonly<NodeJS.ProcessEnv>;
    readonly quiet?: boolean;
  },
  ...scriptArguments: readonly string[]
): ChildProcess {
  return spawn(process.execPath, [script, ...scriptArguments], {
    ...options,
    stdio: quiet ? ['ignore', 'ignore', 'inherit'] : 'inherit',
  });
}

/**
 * Waits until `url` answers with a success, asking again every `readyInterval`,
 * and fails once `deadline` has passed. Each attempt starts after the one
 * before it has failed.
 */
async function waitFor(
  url: string,
  deadline = Date.now() + readyTimeout,
): Promise<void> {
  if (await isAnswering(url)) {
    return;
  }
  if (Date.now() >= deadline) {
    throw new Error(`${url} did not answer in time.`);
  }
  await delay(readyInterval);
  await waitFor(url, deadline);
}
