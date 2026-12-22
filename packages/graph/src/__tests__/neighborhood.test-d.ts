import type { NodeAttributes } from '@dubbddb/contracts';
import type { Database } from '@dubbddb/db';
import { describe, expectTypeOf, it } from 'vitest';

// tsc checks this file and Vitest doesn't run it: an assertion about types
// alone asserts nothing while the tests run.
describe('readNeighborhood', () => {
  it('names roles and media as the catalog does', () => {
    expectTypeOf<
      Extract<NodeAttributes, { kind: 'credit' }>['role']
    >().toEqualTypeOf<Database['credit']['role']>();
    expectTypeOf<
      Extract<NodeAttributes, { kind: 'work' }>['medium']
    >().toEqualTypeOf<Database['work']['medium']>();
  });
});
