import type {
  EdgeAttributes,
  Neighborhood,
  NeighborhoodEdge,
  NeighborhoodNode,
} from '@dubbddb/contracts';
import { neighborhoodNodeSchema } from '@dubbddb/contracts';
import type { Driver } from 'neo4j-driver';
import { z } from 'zod';

import { cypher } from './cypher.ts';

/**
 * Finds the person, the characters they voiced, and every credit for those
 * characters, with the person, production, and work that each credit names.
 * Each node comes back as its properties, its id among them, plus its kind.
 *
 * A node that a link created holds only its id until its own row syncs. A
 * person who is still such a node isn't found, and a credit that names one
 * waits until the node fills in.
 */
const neighborhoodQuery = cypher`
  match (center:Person {id: $id})
  where center.name is not null
  call (center) {
    match (center)<-[:BY]-(:Credit)-[:AS]->(character:Character)
    with distinct character
    match (credit:Credit)-[:AS]->(character),
      (credit)-[:BY]->(person:Person),
      (credit)-[:IN]->(production:Production)-[:OF]->(work:Work)
    where character.name is not null
      and person.name is not null
      and production.name is not null
      and work.title is not null
    return collect({
      character: character {.*, kind: 'character'},
      credit: credit {.*, kind: 'credit'},
      person: person {.*, kind: 'person'},
      production: production {.*, kind: 'production'},
      work: work {.*, kind: 'work'}
    }) as credits
  }
  return center {.*, kind: 'person'} as center, credits
`;

/**
 * A node as the query returns it, made into a node of the neighborhood: its id
 * becomes the key, and the rest are its attributes, which the contract checks.
 */
const nodeSchema = z
  .looseObject({ id: z.string() })
  .transform(({ id, ...attributes }) => ({ attributes, key: id }))
  .pipe(neighborhoodNodeSchema);

const resultSchema = z.object({
  center: nodeSchema,
  credits: z.array(
    z.object({
      character: nodeSchema,
      credit: nodeSchema,
      person: nodeSchema,
      production: nodeSchema,
      work: nodeSchema,
    }),
  ),
});

/**
 * How graphology builds every neighborhood: each edge leads one way, and two
 * nodes have at most one edge between them.
 */
const options = {
  allowSelfLoops: false,
  multi: false,
  type: 'directed',
} as const;

/**
 * Reads the part of the graph around the person with `id`: the characters they
 * voiced, every credit for those characters, and the people, productions, and
 * works that the credits name. Returns nothing when the graph doesn't have the
 * person's row, as when it was added a moment ago.
 */
export async function readNeighborhood(
  graph: Driver,
  id: string,
): Promise<Neighborhood | undefined> {
  const { records } = await graph.executeQuery(neighborhoodQuery, { id });
  const [record] = records;
  if (record === undefined) {
    return undefined;
  }
  const { center, credits } = resultSchema.parse(record.toObject());
  return {
    attributes: {},
    edges: uniqueByKey(
      credits.flatMap(({ character, credit, person, production, work }) => [
        edge(credit, 'as', character),
        edge(credit, 'by', person),
        edge(credit, 'in', production),
        edge(production, 'of', work),
      ]),
    ),
    nodes: uniqueByKey([
      center,
      ...credits.flatMap(({ character, credit, person, production, work }) => [
        character,
        credit,
        person,
        production,
        work,
      ]),
    ]),
    options,
  };
}

/**
 * Orders two keys one UTF-16 code unit at a time, so the order is the same in
 * every locale.
 */
function compareKeys(
  left: { readonly key: string },
  right: { readonly key: string },
): number {
  if (left.key === right.key) {
    return 0;
  }
  return left.key < right.key ? -1 : 1;
}

/**
 * The edge of `kind` from `source` to `target`. A credit has one edge of each
 * kind, and a production one to its work, so the source and the kind make a key
 * that is unique and stays the same.
 */
function edge(
  source: NeighborhoodNode,
  kind: EdgeAttributes['kind'],
  target: NeighborhoodNode,
): NeighborhoodEdge {
  return {
    attributes: { kind },
    key: `${source.key}:${kind}`,
    source: source.key,
    target: target.key,
  };
}

/**
 * One of each key in `items`, in key order, so the same graph always makes the
 * same body.
 */
function uniqueByKey<Item extends { readonly key: string }>(
  items: readonly Item[],
): Item[] {
  return new Map(items.map((item) => [item.key, item]))
    .values()
    .toArray()
    .toSorted(compareKeys);
}
