// Vitest's own formatter, which runs in browsers as well as in Node, so the
// stories' runs in Chromium use this check too (ADR 0021).
import { format } from '@vitest/utils/display';
import { afterEach, beforeEach, vi } from 'vitest';

/**
 * The console methods that a test may not write to without asserting what it
 * wrote. React, TanStack, and Node report problems through them, and in a test
 * that passes, their output scrolls by unread.
 */
const checkedMethods = ['error', 'warn'] as const;

/** A console method whose output fails a test. */
export type CheckedMethod = (typeof checkedMethods)[number];

/**
 * Fails the current test, with what it wrote, if it wrote to a checked console
 * method and didn't take the output with takeConsoleCalls.
 */
export function checkConsole(): void {
  const written = checkedMethods.flatMap((method) =>
    takeConsoleCalls(method).map(
      (call) =>
        `console.${method}: ${format(call.map((value) => withStack(value)))}`,
    ),
  );
  if (written.length > 0) {
    throw new Error(
      [
        'The test wrote to the console. A test that expects output takes it with takeConsoleCalls and asserts it.',
        ...written,
      ].join('\n\n'),
    );
  }
}

/**
 * Hands the current test the calls it has made to `console[method]`, each as
 * its arguments, so that it can assert output it expects. The calls it takes no
 * longer fail it.
 */
export function takeConsoleCalls(method: CheckedMethod): unknown[][] {
  // For a method that is already a spy, spyOn returns that spy: the one this
  // module put in place before the test.
  const spy = vi.spyOn(console, method);
  const calls: unknown[][] = [...spy.mock.calls];
  spy.mockClear();
  return calls;
}

/**
 * `value`, unless it's an error, which is given as its stack: where it was
 * raised as well as its message, as Node prints an error. The formatter prints
 * an error as its name and message alone.
 */
function withStack(value: unknown): unknown {
  return value instanceof Error ? (value.stack ?? String(value)) : value;
}

// Before each test, the checked methods write to spies instead of the
// terminal, and after it, the check fails the test if they were called. Each
// suite lists this module first in setupFiles, so its check runs last, after
// the suite's own cleanup, which can write to the console too.
beforeEach(() => {
  for (const method of checkedMethods) {
    vi.spyOn(console, method).mockImplementation((): undefined => undefined);
  }
});

afterEach(() => {
  checkConsole();
});
