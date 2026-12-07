import { describe, expect, it } from 'vitest';

import { getRouter } from '../../src/app/router.ts';

describe('getRouter', () => {
  it('gives each router a query client of its own', () => {
    const first = getRouter().options.context.queryClient;
    const second = getRouter().options.context.queryClient;
    expect(first).not.toBe(second);
  });
});
