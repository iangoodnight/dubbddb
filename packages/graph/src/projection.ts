import type { Database } from '@dubbddb/db';
import type { Kysely } from 'kysely';

import type { NodeLabel } from './schema.ts';

/** The catalog tables the graph carries, and the node label for each. */
export const graphEntities = {
  character: 'Character',
  credit: 'Credit',
  person: 'Person',
  production: 'Production',
  work: 'Work',
} as const satisfies Record<string, NodeLabel>;

/** A catalog table that the graph carries, such as `person`. */
export type GraphEntity = keyof typeof graphEntities;

/**
 * A relationship that a foreign key becomes. The type names the reference: a
 * credit is BY a person, AS a character, and IN a production, and a production
 * is OF a work.
 */
export interface LinkSpec {
  readonly label: NodeLabel;
  readonly type: 'AS' | 'BY' | 'IN' | 'OF';
}

/** Each table's relationships, in the order a projected row lists targets. */
export const linkSpecs = {
  character: [],
  credit: [
    { label: 'Person', type: 'BY' },
    { label: 'Character', type: 'AS' },
    { label: 'Production', type: 'IN' },
  ],
  person: [],
  production: [{ label: 'Work', type: 'OF' }],
  work: [],
} as const satisfies Record<GraphEntity, readonly LinkSpec[]>;

/**
 * A row as the graph holds it: its node's properties, and the ids of the rows
 * its links point to, in `linkSpecs` order. Neo4j stores no nulls, so a column
 * left empty has no property.
 */
export interface ProjectedRow {
  readonly id: string;
  readonly links: readonly string[];
  readonly properties: Readonly<Record<string, boolean | string>>;
}

/** One row by id, or a page of rows whose ids sort after `after`. */
export type RowSelection =
  { readonly after: string; readonly limit: number } | { readonly id: string };

/**
 * Reads a selection of one table's rows as the graph holds them, in id order.
 */
type RowReader = (
  database: Kysely<Database>,
  selection: RowSelection,
) => Promise<ProjectedRow[]>;

/** Reads rows of `entity` as the graph holds them, in id order. */
export async function readRows(
  database: Kysely<Database>,
  entity: GraphEntity,
  selection: RowSelection,
): Promise<ProjectedRow[]> {
  return await rowReaders[entity](database, selection);
}

/** Reads characters or people, which have the same columns and no links. */
async function readNamedRows(
  database: Kysely<Database>,
  entity: 'character' | 'person',
  selection: RowSelection,
): Promise<ProjectedRow[]> {
  const query = database
    .selectFrom(entity)
    .select(['id', 'name', 'nameLanguage'])
    .orderBy('id');
  const rows = await (
    'id' in selection
      ? query.where('id', '=', selection.id)
      : query.where('id', '>', selection.after).limit(selection.limit)
  ).execute();
  return rows.map(({ id, ...properties }) => ({
    id,
    links: [],
    properties,
  }));
}

/** The reader of each table that the graph carries. */
const rowReaders = {
  character: async (database, selection) =>
    await readNamedRows(database, 'character', selection),
  credit: async (database, selection) => {
    const query = database
      .selectFrom('credit')
      .select([
        'id',
        'characterId',
        'creditedAs',
        'personId',
        'productionId',
        'role',
      ])
      .orderBy('id');
    const rows = await (
      'id' in selection
        ? query.where('id', '=', selection.id)
        : query.where('id', '>', selection.after).limit(selection.limit)
    ).execute();
    return rows.map(
      ({
        characterId,
        creditedAs,
        id,
        personId,
        productionId,
        ...properties
      }) => ({
        id,
        links: [personId, characterId, productionId],
        properties: {
          ...properties,
          ...(creditedAs !== null && { creditedAs }),
        },
      }),
    );
  },
  person: async (database, selection) =>
    await readNamedRows(database, 'person', selection),
  production: async (database, selection) => {
    const query = database
      .selectFrom('production')
      .select(['id', 'isOriginal', 'language', 'name', 'workId'])
      .orderBy('id');
    const rows = await (
      'id' in selection
        ? query.where('id', '=', selection.id)
        : query.where('id', '>', selection.after).limit(selection.limit)
    ).execute();
    return rows.map(({ id, workId, ...properties }) => ({
      id,
      links: [workId],
      properties,
    }));
  },
  work: async (database, selection) => {
    const query = database
      .selectFrom('work')
      .select(['id', 'medium', 'title', 'titleLanguage'])
      .orderBy('id');
    const rows = await (
      'id' in selection
        ? query.where('id', '=', selection.id)
        : query.where('id', '>', selection.after).limit(selection.limit)
    ).execute();
    return rows.map(({ id, ...properties }) => ({
      id,
      links: [],
      properties,
    }));
  },
} satisfies Record<GraphEntity, RowReader>;
