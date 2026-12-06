import type { Database } from '@dubbddb/db';
import type { Kysely } from 'kysely';

import { type Driver, type EagerResult, int, type Integer } from 'neo4j-driver';

import { cypher } from './cypher.ts';
import {
  graphEntities,
  type GraphEntity,
  linkSpecs,
  type ProjectedRow,
  readRows,
} from './projection.ts';
import { applySchema } from './schema.ts';

/**
Rows that others point to come first, so every link finds its node.
*/
const rebuildOrder = [
  'work',
  'production',
  'person',
  'character',
  'credit',
] as const satisfies readonly GraphEntity[];

/**
How many rows each read and write takes, unless the caller says otherwise.
*/
const defaultBatchSize = 500;

/**
Sorts before every UUID, so the first page starts at the beginning.
*/
const beforeFirstId = '00000000-0000-0000-0000-000000000000';

/**
Recreates the graph from Postgres: clears it, applies its schema, then copies
every row in batches, the rows that others point to first. Returns how many
rows of each table it copied.
*/
export async function rebuildGraph(
  database: Kysely<Database>,
  graph: Driver,
  batchSize = defaultBatchSize,
): Promise<Record<GraphEntity, number>> {
  await clearGraph(graph, batchSize);
  await applySchema(graph);
  const counts = { character: 0, credit: 0, person: 0, production: 0, work: 0 };
  for (const entity of rebuildOrder) {
    let after = beforeFirstId;
    let pageSize = batchSize;
    while (pageSize === batchSize) {
      const rows = await readRows(database, entity, {
        after,
        limit: batchSize,
      });
      if (rows.length > 0) {
        await writeBatch(graph, entity, rows);
        counts[entity] += rows.length;
        after = rows.at(-1)?.id ?? after;
      }
      pageSize = rows.length;
    }
  }
  return counts;
}

/**
Deletes every node and relationship, a batch at a time.
*/
async function clearGraph(graph: Driver, batchSize: number): Promise<void> {
  let deleted: number;
  do {
    const { records } = await graph.executeQuery<
      EagerResult<{ deleted: Integer }>
    >(
      cypher`match (node) with node limit $limit detach delete node
        return count(*) as deleted`,
      { limit: int(batchSize) },
    );
    deleted = records[0]?.get('deleted').toNumber() ?? 0;
  } while (deleted > 0);
}

/**
Writes a batch of one table's rows, with their relationships.
*/
async function writeBatch(
  graph: Driver,
  entity: GraphEntity,
  rows: readonly ProjectedRow[],
): Promise<void> {
  const links = linkSpecs[entity].map(({ label, type }, index) => {
    const target = `target${String(index)}`;
    return cypher`
      merge (${target}:${label} {id: row.links[${String(index)}]})
      merge (node)-[:${type}]->(${target})`;
  });
  await graph.executeQuery(
    [
      'unwind $rows as row',
      cypher`merge (node:${graphEntities[entity]} {id: row.id})`,
      'set node = row.properties',
      ...links,
    ].join('\n'),
    {
      rows: rows.map((row) => ({
        id: row.id,
        links: row.links,
        properties: { ...row.properties, id: row.id },
      })),
    },
  );
}
