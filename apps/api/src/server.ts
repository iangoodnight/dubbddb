// Runs the API with the settings in its environment: it connects to both
// databases and serves HTTP until it gets SIGINT or SIGTERM, then finishes the
// requests in flight and closes its connections. Run it with `pnpm api:dev`
// from the repository root, which reads `.env` and restarts on changes.
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import type { FastifyBaseLogger } from 'fastify';
import { inspect } from 'node:util';

import packageJson from '../package.json' with { type: 'json' };

import { buildApp } from './app.ts';
import type { Settings } from './environment.ts';
import { parseEnvironment } from './environment.ts';
import { invitationStore } from './invitations.ts';
import { createAuth } from './lib/auth/auth.ts';
import { createMailer } from './lib/email/email.ts';
import {
  releaseName,
  reportError,
  startMonitoring,
  stopMonitoring,
} from './lib/monitoring/monitoring.ts';
import { closeOnExit } from './lib/shutdown/shutdown.ts';
import { sendCodesBy } from './sign-in-mail.ts';

/** How long the API may take to close before it exits anyway. */
const closeWithin = 10_000;

/**
 * How long requests in flight have to finish once the API starts to close. The
 * rest of `closeWithin` is for the databases, and for Sentry, which may take
 * two seconds to send its last reports.
 */
const finishWithin = 7_000;

/**
 * How long the event loop may go without catching up before the API sheds load.
 * On a machine whose CPU Fly has slowed, one large page alone can take 0.7 s of
 * it (ADR 0027).
 */
const shedLoadAfter = 1_000;

async function start(settings: Settings): Promise<void> {
  const { accounts } = settings;
  if (accounts === undefined) {
    throw new Error(
      'The API serves accounts, so it needs API_URL, AUTH_SECRET, MAIL_FROM, SMTP_HOST, and SMTP_PORT. .env.example sets them for the local stack.',
    );
  }
  const [webOrigin] = settings.corsOrigins;
  if (webOrigin === undefined) {
    throw new Error(
      'CORS_ORIGINS names no web app, whose page GitHub and Discord send people back to.',
    );
  }
  // Before the app is built, so Sentry's Fastify integration attaches to it.
  startMonitoring({
    ...settings.monitoring,
    release: releaseName(packageJson.version, settings.commit),
  });
  const database = createDatabase(settings.databaseUrl, {
    maxConnections: settings.databasePoolSize,
  });
  const graph = createGraph(settings.graph);
  const mailer = createMailer(accounts.mail);
  // Better Auth logs through the app's logger, which the app makes.
  const logs: { logger?: FastifyBaseLogger } = {};
  const auth = createAuth({
    baseUrl: accounts.apiUrl,
    database,
    invitations: invitationStore(database),
    log: (level, message) => {
      logs.logger?.[level](message);
    },
    origins: settings.corsOrigins,
    providers: accounts.providers,
    secret: accounts.secret,
    sendCode: sendCodesBy(mailer, reportError),
    signups: accounts.signups,
    webOrigin,
  });
  const app = await buildApp({
    auth,
    commit: settings.commit,
    corsOrigins: settings.corsOrigins,
    database,
    finishWithin,
    graph,
    logLevel: settings.logLevel,
    noindex: settings.noindex,
    readers: settings.readers,
    shedLoadAfter,
    version: packageJson.version,
  });
  logs.logger = app.log;
  const close = async (): Promise<void> => {
    await app.close();
    await Promise.all([
      database.destroy(),
      graph.close(),
      mailer[Symbol.asyncDispose](),
      stopMonitoring(),
    ]);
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
    `${error instanceof Error ? error.message : inspect(error)}\n`,
  );
  process.exitCode = 1;
}
