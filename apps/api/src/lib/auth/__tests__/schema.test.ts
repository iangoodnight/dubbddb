import { createDatabase } from '@dubbddb/db';
import { randomBytes } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { expectedSchema } from '../auth.ts';

const database = createDatabase(inject('databaseUrl'));

afterAll(async () => {
  await database.destroy();
});

/** How many random bytes the test's secret holds. */
const secretBytes = 32;

/**
 * The Postgres types that hold each of Better Auth's field types. Ids that
 * point at accounts are UUIDs, and a role is the `account_role` enum.
 */
const columnTypes: Readonly<Record<string, readonly string[]>> = {
  boolean: ['bool'],
  date: ['timestamptz'],
  number: ['int4', 'int8'],
  string: ['text', 'uuid', 'account_role'],
};

/**
 * A camelCase name in snake_case, as the migrations name tables and columns
 * (ADR 0008).
 */
function snakeCase(name: string): string {
  return name.replaceAll(/[A-Z]/gv, (letter) => `_${letter.toLowerCase()}`);
}

const schema = expectedSchema({
  baseUrl: 'http://localhost:3000',
  database,
  // The schema doesn't depend on invitations, so none are kept.
  /* eslint-disable @typescript-eslint/require-await -- Invitations answer with promises, and these stand-ins have nothing to wait for. */
  invitations: {
    claim: async () => undefined,
    isValid: async () => false,
    recordUse: async () => undefined,
  },
  /* eslint-enable @typescript-eslint/require-await -- The rest needs no exception. */
  origins: [],
  secret: randomBytes(secretBytes).toString('base64'),
  sendCode: () => undefined,
  signups: 'invitation',
  webOrigin: 'http://localhost:5173',
});

const introspected = await database.introspection.getTables();
const tables = new Map(
  introspected.map((table) => [
    table.name,
    new Map(table.columns.map((column) => [column.name, column])),
  ]),
);

/** Every field of Better Auth's, by its model and its column. */
const fields = Object.entries(schema).flatMap(([model, { fields: each }]) =>
  Object.entries(each).map(([field, attributes]) => ({
    column: snakeCase(attributes.fieldName ?? field),
    isRequired: attributes.required ?? false,
    table: snakeCase(model),
    type: String(attributes.type),
  })),
);

describe("Better Auth's schema", () => {
  it.each(Object.keys(schema).map((model) => snakeCase(model)))(
    'has the table %s, keyed by id',
    (table) => {
      expect(tables.get(table)?.has('id')).toBe(true);
    },
  );

  it.each(fields)(
    'has $table.$column, of a type that holds $type',
    ({ column, table, type }) => {
      const found = tables.get(table)?.get(column);
      expect(found).toBeDefined();
      expect(columnTypes[type]).toContain(found?.dataType);
    },
  );

  it.each(fields)(
    'has $table.$column empty only when Better Auth allows it',
    ({ column, isRequired, table }) => {
      const found = tables.get(table)?.get(column);
      const mayBeLeftOut =
        (found?.isNullable ?? false) || (found?.hasDefaultValue ?? false);
      expect(isRequired ? !(found?.isNullable ?? true) : mayBeLeftOut).toBe(
        true,
      );
    },
  );
});
