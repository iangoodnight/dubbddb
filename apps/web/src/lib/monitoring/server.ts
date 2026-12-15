import * as Sentry from '@sentry/tanstackstart-react';

import { type MonitoringSettings, sentryOptions } from './options.ts';

/**
Starts reporting the web server's errors to Sentry when `settings.dsn` is set
(ADR 0020).
*/
export function monitorServer(settings: MonitoringSettings): void {
  const options = sentryOptions(settings);
  if (options !== undefined) {
    Sentry.init(options);
  }
}

/**
Reports an error that escaped the server's handling of a request. Does nothing
unless monitoring started.
*/
export function reportServerError(error: unknown): void {
  Sentry.captureException(error);
}
