import { describe, expect, it } from 'vitest';

import { checkConsole, takeConsoleCalls } from '../console.ts';

describe('the console check', () => {
  it('passes a test that writes nothing to the console', () => {
    expect(() => {
      checkConsole();
    }).not.toThrow();
  });

  it('fails a test that writes to console.error or console.warn, with what it wrote', () => {
    // eslint-disable-next-line no-console -- The test writes to console.error to check that the check reports it.
    console.error('The %s broke.', 'pipe');
    // eslint-disable-next-line no-console -- The test writes to console.warn to check that the check reports it.
    console.warn(new Error('A warning'));
    expect(() => {
      checkConsole();
    }).toThrow(
      /console\.error: The pipe broke\.\n{2}console\.warn: Error: A warning\n\s+at /v,
    );
  });

  it('hands a test what it wrote, which then no longer fails it', () => {
    // eslint-disable-next-line no-console -- The test writes to console.warn to take what it wrote.
    console.warn('Expected', 1);
    expect(takeConsoleCalls('warn')).toStrictEqual([['Expected', 1]]);
    expect(() => {
      checkConsole();
    }).not.toThrow();
  });
});
