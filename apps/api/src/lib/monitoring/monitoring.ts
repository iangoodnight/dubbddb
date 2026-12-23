import * as Sentry from '@sentry/node';

/**
 * Lines of source around each frame of a stack trace. They come from our own
 * code, never from a reader's data.
 */
const frameContextLines = 5;

/**
 * What Sentry may collect about a request, every category named, so an SDK
 * update that adds one fails the type check until it's decided here (ADR 0020).
 * Nothing identifies a reader: no user, cookies, headers but the user agent,
 * bodies, query strings, or local variables.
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
} satisfies Sentry.ExhaustiveDataCollection;

/** Sentry's integrations, as its SDK lists its defaults. */
type Integrations = ReturnType<typeof Sentry.getDefaultIntegrations>;

/**
 * Sentry's default integrations, less the sessions it counts for its release
 * health: the process's own session is left out, and the HTTP integration,
 * which counts every request as one, is replaced by one that counts none.
 * Errors only (ADR 0020).
 */
function withoutSessions(defaults: Readonly<Integrations>): Integrations {
  return defaults
    .filter(({ name }) => name !== 'ProcessSession')
    .map((integration) =>
      integration.name === 'Http'
        ? Sentry.httpIntegration({ sessions: false })
        : integration,
    );
}

/**
 * How long `stopMonitoring` waits for reports still being sent, in
 * milliseconds.
 */
const flushTimeout = 2_000;

/** Where and how the API reports its errors. */
export interface MonitoringOptions {
  /** The Sentry project's key. Without it, nothing is reported. */
  readonly dsn?: string | undefined;
  /** `staging` or `production`. */
  readonly environment?: string | undefined;
  /** The running release: its version, and its commit when known. */
  readonly release: string;
  /** Where reports go instead of to Sentry, as in tests. */
  readonly transport?: Sentry.NodeOptions['transport'];
}

/** What a report carries beside its error. */
export interface ReportDetails {
  /**
   * Short values that Sentry indexes, so that its issues can be searched and
   * filtered by them, such as the task of a graph job that failed. They name
   * things, never hold what a reader sent.
   */
  readonly tags?: Readonly<Record<string, string>>;
}

/**
 * Names the signed-in account on the reports of the request being handled, by
 * its id alone, so one curator's repeated error reads as one person's: never
 * its email address or public name (ADR 0020). Each request has its own scope,
 * so the name goes no further.
 */
export function nameAccountOnReports(accountId: string): void {
  Sentry.getIsolationScope().setUser({ id: accountId });
}

/**
 * The release's name in Sentry: the version, and the commit when known, as
 * `0.1.0+<commit>`.
 */
export function releaseName(
  version: string,
  commit: string | undefined,
): string {
  return commit === undefined ? version : `${version}+${commit}`;
}

/**
 * Reports `error` to Sentry, with `details`, as a graph job that fails and the
 * test error that rehearses the setup do. Does nothing unless monitoring
 * started.
 */
export function reportError(
  error: unknown,
  { tags }: ReportDetails = {},
): void {
  Sentry.captureException(
    error,
    tags === undefined ? {} : { tags: { ...tags } },
  );
}

/**
 * Sentry's settings for `options`, or `undefined` when there's no key to report
 * with. Errors only: no tracing or sessions (ADR 0020).
 */
export function sentryOptions(
  options: MonitoringOptions,
): Sentry.NodeOptions | undefined {
  if (options.dsn === undefined) {
    return undefined;
  }
  return {
    dataCollection,
    dsn: options.dsn,
    environment: options.environment,
    integrations: withoutSessions,
    release: options.release,
    ...(options.transport !== undefined && { transport: options.transport }),
  };
}

/**
 * Starts reporting the API's errors to Sentry, when `options.dsn` is set. Call
 * it before building the Fastify app: Sentry's Fastify integration attaches as
 * the app is created, and then reports every error the API answers with a
 * `5xx`.
 */
export function startMonitoring(options: MonitoringOptions): void {
  const settings = sentryOptions(options);
  if (settings !== undefined) {
    Sentry.init(settings);
  }
}

/** Sends the reports still waiting, then stops reporting. */
export async function stopMonitoring(): Promise<void> {
  await Sentry.close(flushTimeout);
}
