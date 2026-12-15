import type {
  ExhaustiveDataCollection,
  init,
} from '@sentry/tanstackstart-react';

/**
Where and how the web app reports its errors (ADR 0020).
*/
export interface MonitoringSettings {
  /**
  The Sentry project's key. Without it, nothing is reported.
  */
  readonly dsn?: string | undefined;
  /**
  `staging` or `production`.
  */
  readonly environment?: string | undefined;
  /**
  The release, which its source maps belong to.
  */
  readonly release?: string | undefined;
}

export type SentryOptions = NonNullable<Parameters<typeof init>[0]>;

/**
Lines of source around each frame of a stack trace. They come from our own
code, never from a reader's data.
*/
const frameContextLines = 5;

/**
What Sentry may collect, every category named, so an SDK update that adds one
fails the type check until it's decided here. Nothing identifies a reader: no
user or IP address, cookies, headers but the user agent, bodies, query strings,
or local variables.
*/
const dataCollection = {
  cookies: false,
  databaseQueryData: false,
  frameContextLines,
  genAI: { inputs: false, outputs: false },
  graphQL: { document: false, variables: false },
  httpBodies: [],
  httpHeaders: { request: { allow: ['user-agent'] }, response: false },
  mcp: { inputs: false, outputs: false },
  queues: false,
  stackFrameVariables: false,
  urlQueryParams: false,
  userInfo: false,
} satisfies ExhaustiveDataCollection;

/**
Sentry's settings for `settings`, or `undefined` when there's no key to report
with. Errors only: no tracing, replay, or logs.
*/
export function sentryOptions(
  settings: MonitoringSettings,
): SentryOptions | undefined {
  if (settings.dsn === undefined) {
    return undefined;
  }
  return {
    dataCollection,
    dsn: settings.dsn,
    environment: settings.environment,
    release: settings.release,
  };
}
