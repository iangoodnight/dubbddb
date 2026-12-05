import type { Database } from '@dubbddb/db';
import type { Kysely } from 'kysely';

import type { NodeLabel } from './schema.ts';

/**
The catalog tables the graph carries, and the node label for each.
*/
export const graphEntities = {
  character: 'Character',
  credit: 'Credit',
  person: 'Person',
  production: 'Production',
  work: 'Work',
} as const satisfies Record<string, NodeLabel>;

export type GraphEntity = keyof typeof graphEntities;

/**
A relationship that a foreign key becomes. The type names the reference: a
credit is BY a person, AS a character, and IN a production, and a production
is OF a work.
*/
export interface LinkSpec {
  readonly label: NodeLabel;
  readonly type: 'AS' | 'BY' | 'IN' | 'OF';
}

/**
Each table's relationships, in the order a projected row lists targets.
*/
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
A row as the graph holds it: its node's properties, and the ids of the rows its
links point to, in `linkSpecs` order.
*/
export interface ProjectedRow {
  readonly id: string;
  readonly links: readonly string[];
  readonly properties: Readonly<Record<string, boolean | null | string>>;
}

/**
One row by id, or a page of rows whose ids sort after `after`.
*/
export type RowSelection =
  { readonly after: string; readonly limit: number } | { readonly id: string };

/**
Reads rows of `entity` as the graph holds them, in id order.
*/
export async function readRows(
  database: Kysely<Database>,
  entity: GraphEntity,
  selection: RowSelection,
): Promise<ProjectedRow[]> {
  switch (entity) {
    case 'character':
    case 'person': {
      const query = database
        .selectFrom(entity)
        .select(['id', 'name', 'name_language'])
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
    case 'credit': {
      const query = database
        .selectFrom('credit')
        .select([
          'id',
          'character_id',
          'credited_as',
          'person_id',
          'production_id',
          'role',
        ])
        .orderBy('id');
      const rows = await (
        'id' in selection
          ? query.where('id', '=', selection.id)
          : query.where('id', '>', selection.after).limit(selection.limit)
      ).execute();
      return rows.map(
        ({ character_id, id, person_id, production_id, ...properties }) => ({
          id,
          links: [person_id, character_id, production_id],
          properties,
        }),
      );
    }
    case 'production': {
      const query = database
        .selectFrom('production')
        .select(['id', 'is_original', 'language', 'name', 'work_id'])
        .orderBy('id');
      const rows = await (
        'id' in selection
          ? query.where('id', '=', selection.id)
          : query.where('id', '>', selection.after).limit(selection.limit)
      ).execute();
      return rows.map(({ id, work_id, ...properties }) => ({
        id,
        links: [work_id],
        properties,
      }));
    }
    case 'work': {
      const query = database
        .selectFrom('work')
        .select(['id', 'medium', 'title', 'title_language'])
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
  }
}
