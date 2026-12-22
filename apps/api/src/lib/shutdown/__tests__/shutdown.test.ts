import { describe, expect, it, vi } from 'vitest';

import type { ShutdownLogger } from '../shutdown.ts';
import { closeOnExit } from '../shutdown.ts';

/** What close-with-grace calls when the process is asked to stop. */
type Handler = (event: {
  readonly err?: Error;
  readonly signal?: string;
}) => Promise<void>;

// close-with-grace listens to the process's signals and exits it, so a stand-in
// takes its place, and the tests call the handler it was given themselves.
const standIn = vi.hoisted(() =>
  vi.fn<(options: unknown, handler: Handler) => void>(),
);
// eslint-disable-next-line vitest/prefer-import-in-mock -- close-with-grace's default export has overloads, which the typed form asks the stand-in to take on, and a stand-in with one signature can't.
vi.mock('close-with-grace', () => ({ default: standIn }));

const delay = 1_000;

/**
 * Calls closeOnExit with `close`, and returns the handler it gave
 * close-with-grace.
 */
function install(close: (error: Error | undefined) => Promise<void>): Handler {
  const logger = { error: vi.fn<ShutdownLogger['error']>() };
  closeOnExit({ delay, logger }, close);
  const call = standIn.mock.lastCall;
  if (call === undefined) {
    throw new Error('closeOnExit gave close-with-grace nothing.');
  }
  const [options, handler] = call;
  expect(options).toStrictEqual({ delay, logger });
  return handler;
}

describe('closeOnExit', () => {
  it('closes with the error that stopped the process', async () => {
    const close = vi.fn<(error: Error | undefined) => Promise<void>>();
    const error = new Error('Uncaught.');
    await install(close)({ err: error });
    expect(close).toHaveBeenCalledExactlyOnceWith(error);
  });

  it('closes with no error when a signal stopped the process', async () => {
    const close = vi.fn<(error: Error | undefined) => Promise<void>>();
    await install(close)({ signal: 'SIGTERM' });
    expect(close).toHaveBeenCalledExactlyOnceWith(undefined);
  });
});
