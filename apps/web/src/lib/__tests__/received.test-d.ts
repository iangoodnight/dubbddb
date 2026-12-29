import type { NodeAttributes, Person, Role } from '@dubbddb/contracts';
import { personSchema } from '@dubbddb/contracts';
import { describe, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';

import type { Received } from '../received.ts';
import { received } from '../received.ts';

// tsc checks this file and Vitest doesn't run it: an assertion about types
// alone asserts nothing while the tests run.
describe('Received', () => {
  it("adds undefined to an enum's values", () => {
    expectTypeOf<Received<Role>>().toEqualTypeOf<Role | undefined>();
  });

  it('adds undefined to the objects that a union tells apart', () => {
    type Attributes = Received<NodeAttributes>;
    expectTypeOf<Extract<Attributes, undefined>>().toEqualTypeOf<undefined>();
    expectTypeOf<NonNullable<Attributes>['kind']>().toEqualTypeOf<
      NodeAttributes['kind']
    >();
    expectTypeOf<Extract<Attributes, { kind: 'work' }>>().toEqualTypeOf<{
      readonly kind: 'work';
      readonly medium:
        'anime' | 'game' | 'live_action' | 'western_animation' | undefined;
      readonly title: string;
      readonly titleLanguage: string;
    }>();
  });

  it('looks inside members and lists, and leaves everything else', () => {
    interface Body {
      readonly count: number;
      readonly isPaged: false;
      readonly note?: string | undefined;
      readonly roles: readonly Role[];
      readonly type: 'list';
    }
    expectTypeOf<Received<Body>>().toEqualTypeOf<{
      readonly count: number;
      readonly isPaged: false;
      readonly note?: string | undefined;
      readonly roles: readonly (Role | undefined)[];
      readonly type: 'list';
    }>();
  });
});

describe('received', () => {
  // The contracts' Person is read-only, and the type that Zod infers from the
  // schema isn't.
  it('says what it makes of a schema, read-only', () => {
    expectTypeOf(received(personSchema)).toEqualTypeOf<
      z.ZodType<Received<Person>>
    >();
  });
});
