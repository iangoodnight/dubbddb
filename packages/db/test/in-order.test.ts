import { setImmediate as nextTurn } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';

import { inOrder } from '../src/in-order.ts';

describe('inOrder', () => {
  it('starts each step once the one before it has finished', async () => {
    const events: string[] = [];
    await inOrder(['first', 'second', 'third'], async (name) => {
      events.push(`${name} starts`);
      await nextTurn();
      events.push(`${name} ends`);
    });
    expect(events).toStrictEqual([
      'first starts',
      'first ends',
      'second starts',
      'second ends',
      'third starts',
      'third ends',
    ]);
  });

  it('starts no step after one that fails, and fails with it', async () => {
    const started: string[] = [];
    const failure = new Error('The second step failed.');
    await expect(
      inOrder(['first', 'second', 'third'], async (name) => {
        started.push(name);
        await nextTurn();
        if (name === 'second') {
          throw failure;
        }
      }),
    ).rejects.toBe(failure);
    expect(started).toStrictEqual(['first', 'second']);
  });
});
