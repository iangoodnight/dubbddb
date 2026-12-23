import closeWithGrace from 'close-with-grace';

/**
 * Where shutting down reports what goes wrong, such as `close` running out of
 * time.
 */
export interface ShutdownLogger {
  readonly error: (message?: unknown, ...details: readonly unknown[]) => void;
}

/**
 * Calls `close` once, when the process is asked to stop, by a signal such as
 * SIGINT or SIGTERM, or when an error goes uncaught, which `close` receives.
 * The process then exits: with 0 after a signal, and with 1 after an error, or
 * when `close` takes longer than `delay` milliseconds. close-with-grace stays
 * behind this function (ADR 0018).
 */
export function closeOnExit(
  options: { readonly delay: number; readonly logger: ShutdownLogger },
  close: (error: Error | undefined) => Promise<void>,
): void {
  closeWithGrace(options, async ({ err }) => {
    await close(err);
  });
}
