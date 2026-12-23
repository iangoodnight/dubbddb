import * as Sentry from '@sentry/tanstackstart-react';

import type { Integrations, MonitoringSettings } from './options.ts';
import { sentryOptions, withoutSessions } from './options.ts';

/**
 * Starts reporting the web server's errors to Sentry when `settings.dsn` is set
 * (ADR 0020).
 */
export function monitorServer(settings: MonitoringSettings): void {
  const options = sentryOptions(settings);
  if (options !== undefined) {
    Sentry.init({ ...options, integrations: serverIntegrations });
  }
}

/**
 * Reports an error that escaped the server's handling of a request. Does
 * nothing unless monitoring started.
 */
export function reportServerError(error: unknown): void {
  Sentry.captureException(error);
}

/**
 * The server's integrations: Sentry's defaults, less those that report
 * sessions, and with the HTTP integration, which counts every request as one,
 * replaced by one that counts none (ADR 0020).
 */
export function serverIntegrations(
  defaults: Readonly<Integrations>,
): Integrations {
  return withoutSessions(defaults).map((integration) =>
    integration.name === 'Http'
      ? Sentry.httpIntegration({ sessions: false })
      : integration,
  );
}
