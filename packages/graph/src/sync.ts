import type { Database } from '@dubbddb/db';
import type { Kysely } from 'kysely';
import type { Driver } from 'neo4j-driver';

import { isRecord } from '@goodnight-dev/predicate';

import type { NodeLabel } from './schema.ts';

import { cypher } from './cypher.ts';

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
What a sync job carries: a catalog table and a row's id, nothing more.
*/
export interface GraphSyncJob {
  readonly entity: GraphEntity;
  readonly id: string;
}

/**
A relationship from a node to the node of a row it references. The type names
the reference: a credit is BY a person, AS a character, and IN a production,
and a production is OF a work.
*/
interface Link {
  readonly id: string;
  readonly label: NodeLabel;
  readonly type: 'AS' | 'BY' | 'IN' | 'OF';
}

/**
A row's node: the properties it carries and the nodes it points to.
*/
interface Projection {
  readonly links: readonly Link[];
  readonly properties: Readonly<Record<string, boolean | null | string>>;
}

const uuidPattern =
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/v;

/**
Reads a job's payload, and throws on anything else so the job fails.
*/
export function parseGraphSyncJob(payload: unknown): GraphSyncJob {
  if (isRecord(payload)) {
    const { entity, id } = payload;
    if (
      typeof entity === 'string' &&
      typeof id === 'string' &&
      isGraphEntity(entity) &&
      uuidPattern.test(id)
    ) {
      return { entity, id };
    }
  }
  throw new TypeError(`Not a graph sync job: ${JSON.stringify(payload)}`);
}

/**
Copies one catalog row's current state from Postgres into Neo4j: it writes the
row's node, or deletes the node if the row is gone. Running it again, or out of
order with other rows' jobs, ends in the same graph.
*/
export async function syncEntity(
  database: Kysely<Database>,
  graph: Driver,
  job: GraphSyncJob,
): Promise<void> {
  const label = graphEntities[job.entity];
  const projection = await readProjection(database, job);
  await (projection === undefined
    ? graph.executeQuery(
        cypher`match (node:${label} {id: $id}) detach delete node`,
        {
          id: job.id,
        },
      )
    : writeNode(graph, label, job.id, projection));
}

function isGraphEntity(value: string): value is GraphEntity {
  return Object.hasOwn(graphEntities, value);
}

/**
Reads a row's current projection, or `undefined` if the row is gone.
*/
async function readProjection(
  database: Kysely<Database>,
  { entity, id }: GraphSyncJob,
): Promise<Projection | undefined> {
  switch (entity) {
    case 'character':
    case 'person': {
      const row = await database
        .selectFrom(entity)
        .select(['name', 'name_language'])
        .where('id', '=', id)
        .executeTakeFirst();
      return row === undefined ? undefined : { links: [], properties: row };
    }
    case 'credit': {
      const row = await database
        .selectFrom('credit')
        .select([
          'character_id',
          'credited_as',
          'person_id',
          'production_id',
          'role',
        ])
        .where('id', '=', id)
        .executeTakeFirst();
      if (row === undefined) {
        return undefined;
      }
      const { character_id, person_id, production_id, ...properties } = row;
      return {
        links: [
          { id: person_id, label: 'Person', type: 'BY' },
          { id: character_id, label: 'Character', type: 'AS' },
          { id: production_id, label: 'Production', type: 'IN' },
        ],
        properties,
      };
    }
    case 'production': {
      const row = await database
        .selectFrom('production')
        .select(['is_original', 'language', 'name', 'work_id'])
        .where('id', '=', id)
        .executeTakeFirst();
      if (row === undefined) {
        return undefined;
      }
      const { work_id, ...properties } = row;
      return {
        links: [{ id: work_id, label: 'Work', type: 'OF' }],
        properties,
      };
    }
    case 'work': {
      const row = await database
        .selectFrom('work')
        .select(['medium', 'title', 'title_language'])
        .where('id', '=', id)
        .executeTakeFirst();
      return row === undefined ? undefined : { links: [], properties: row };
    }
  }
}

/**
Writes a row's node and its outgoing relationships, replacing what the node
held before. A node a link points to may not have been synced yet, so the link
creates it with just its id, and that row's own job fills it in.
*/
async function writeNode(
  graph: Driver,
  label: NodeLabel,
  id: string,
  { links, properties }: Projection,
): Promise<void> {
  const relinks = links.map(({ label: target, type }, index) => {
    const linkId = cypher`$links[${String(index)}].id`;
    return cypher`
      with node
      call (node) {
        match (node)-[stale:${type}]->(old:${target})
        where old.id <> ${linkId}
        delete stale
      }
      merge (target${String(index)}:${target} {id: ${linkId}})
      merge (node)-[:${type}]->(target${String(index)})`;
  });
  await graph.executeQuery(
    [
      cypher`merge (node:${label} {id: $id})`,
      'set node = $properties',
      ...relinks,
    ].join('\n'),
    {
      id,
      links: links.map((link) => ({ id: link.id })),
      properties: { ...properties, id },
    },
  );
}
