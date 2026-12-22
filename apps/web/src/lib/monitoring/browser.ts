import type { MonitoringSettings, SentryOptions } from './options.ts';
import { sentryOptions } from './options.ts';

/** Fetches Sentry's SDK, a chunk of its own. */
const fetchSdk = async () => await import('./sdk.ts');

/** The part of Sentry's SDK that reports an error. */
interface Reporter {
  readonly captureException: (error: unknown) => unknown;
}

/**
 * Sentry's SDK, or `undefined` when the page couldn't fetch it, as offline,
 * which leaves its errors unreported.
 */
async function importSdk(): Promise<
  Awaited<ReturnType<typeof fetchSdk>> | undefined
> {
  try {
    return await fetchSdk();
  } catch {
    return undefined;
  }
}

/**
 * What the browser's monitoring holds between calls: whether it started, the
 * errors waiting for the SDK, and the SDK once it has loaded.
 */
const state: {
  readonly held: unknown[];
  reporter?: Reporter;
  started: boolean;
} = { held: [], started: false };

/**
 * Starts reporting the browser's errors to Sentry when `settings.dsn` is set
 * (ADR 0020). The SDK loads after the page, and until it has, errors the
 * browser doesn't catch wait here.
 */
export function monitorBrowser(settings: MonitoringSettings): void {
  const options = sentryOptions(settings);
  if (options === undefined || state.started) {
    return;
  }
  state.started = true;
  globalThis.addEventListener('error', holdError);
  globalThis.addEventListener('unhandledrejection', holdRejection);
  whenIdle(() => {
    void loadSdk(options);
  });
}

/**
 * Reports an error that the app caught and showed, such as one that stopped a
 * page from loading. Does nothing unless monitoring started.
 */
export function reportError(error: unknown): void {
  if (state.reporter !== undefined) {
    state.reporter.captureException(error);
  } else if (state.started) {
    state.held.push(error);
  }
}

function holdError(event: ErrorEvent): void {
  state.held.push(event.error ?? event.message);
}

function holdRejection(event: PromiseRejectionEvent): void {
  state.held.push(event.reason);
}

/**
 * Loads Sentry's SDK, a chunk of its own, starts it, and hands it the errors
 * held so far. From then on, its own handlers catch what the browser doesn't.
 */
async function loadSdk(options: SentryOptions): Promise<void> {
  const sentry = await importSdk();
  if (sentry === undefined) {
    return;
  }
  sentry.init(options);
  globalThis.removeEventListener('error', holdError);
  globalThis.removeEventListener('unhandledrejection', holdRejection);
  state.reporter = sentry;
  for (const error of state.held.splice(0)) {
    sentry.captureException(error);
  }
}

/**
 * Runs `task` once the page has loaded and the browser is idle, so the SDK
 * never competes with the page.
 */
function whenIdle(task: () => void): void {
  const idle = (): void => {
    if ('requestIdleCallback' in globalThis) {
      globalThis.requestIdleCallback(task);
    } else {
      globalThis.setTimeout(task, 0);
    }
  };
  if (document.readyState === 'complete') {
    idle();
  } else {
    globalThis.addEventListener('load', idle, { once: true });
  }
}
