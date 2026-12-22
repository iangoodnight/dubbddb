import type { Database } from '@dubbddb/db';
import { isRecord } from '@goodnight-dev/predicate';
import type { Kysely } from 'kysely';
import type { Driver } from 'neo4j-driver';

import { cypher } from './cypher.ts';
import type { GraphEntity, ProjectedRow } from './projection.ts';
import { graphEntities, linkSpecs, readRows } from './projection.ts';

/** What a sync job carries: a catalog table and a row's id, nothing more. */
export interface GraphSyncJob {
  readonly entity: GraphEntity;
  readonly id: string;
}

const uuidPattern =
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/v;

/** Reads a job's payload, and throws on anything else so the job fails. */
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
 * Copies one catalog row's current state from Postgres into Neo4j: it writes
 * the row's node, or deletes the node if the row is gone. Running it again, or
 * out of order with other rows' jobs, ends in the same graph.
 */
export async function syncEntity(
  database: Kysely<Database>,
  graph: Driver,
  { entity, id }: GraphSyncJob,
): Promise<void> {
  const [row] = await readRows(database, entity, { id });
  await (row === undefined
    ? graph.executeQuery(
        cypher`match (node:${graphEntities[entity]} {id: $id}) detach delete node`,
        { id },
      )
    : writeNode(graph, entity, row));
}

function isGraphEntity(value: string): value is GraphEntity {
  return Object.hasOwn(graphEntities, value);
}

/**
 * Writes one row's node and its outgoing relationships, replacing what the node
 * held before. A node a link points to may not have been synced yet, so the
 * link creates it with just its id, and that row's own job fills it in.
 */
async function writeNode(
  graph: Driver,
  entity: GraphEntity,
  row: ProjectedRow,
): Promise<void> {
  const relinks = linkSpecs[entity].map(({ label, type }, index) => {
    const target = `target${String(index)}`;
    const linkId = cypher`$links[${String(index)}]`;
    return cypher`
      with node
      call (node) {
        match (node)-[stale:${type}]->(old:${label})
        where old.id <> ${linkId}
        delete stale
      }
      merge (${target}:${label} {id: ${linkId}})
      merge (node)-[:${type}]->(${target})
    `;
  });
  await graph.executeQuery(
    [
      cypher`merge (node:${graphEntities[entity]} {id: $id})`,
      'set node = $properties',
      ...relinks,
    ].join('\n'),
    {
      id: row.id,
      links: row.links,
      properties: { ...row.properties, id: row.id },
    },
  );
}
