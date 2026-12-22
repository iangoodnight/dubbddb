import { inOrder } from '@dubbddb/db';
import type { Driver } from 'neo4j-driver';

/**
 * The read model's node labels, one for each catalog entity that the graph
 * carries. Every node holds its entity's UUID from Postgres as `id`.
 */
export const nodeLabels = [
  'Character',
  'Credit',
  'Person',
  'Production',
  'Work',
] as const;

/** One of the graph's node labels, such as `Person`. */
export type NodeLabel = (typeof nodeLabels)[number];

/**
 * The graph's schema: a uniqueness constraint on each label's `id`, which also
 * indexes it. Each statement is idempotent, so the whole list runs every time.
 * The graph can always be rebuilt from Postgres, so it needs no migration
 * history: a constraint that has to go gets a `drop constraint ... if exists`
 * here.
 */
export const schemaStatements: readonly string[] = nodeLabels.map(
  (label) =>
    `create constraint ${label.toLowerCase()}_id if not exists for (node:${label}) require node.id is unique`,
);

/**
 * Applies the graph's schema, a statement at a time and in order, since a
 * `drop constraint` has to run before a constraint that replaces it. It is safe
 * to run any number of times.
 */
export async function applySchema(graph: Driver): Promise<void> {
  await inOrder(schemaStatements, async (statement) => {
    await graph.executeQuery(statement);
  });
}
