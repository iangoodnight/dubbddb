import type {
  Neighborhood,
  NeighborhoodEdge,
  Person,
} from '@dubbddb/contracts';
import { neighborhoodSchema, personSchema } from '@dubbddb/contracts';

import { getFromApi } from '../../../lib/api-client.ts';
import type { Received } from '../../../lib/received.ts';

/** A node of a kind that this page knows. */
export type KnownNode = ReceivedNode & {
  readonly attributes: NonNullable<ReceivedNode['attributes']>;
};

/**
 * The part of the graph around a person, as this page shows it: every node and
 * edge is of a kind that the page knows, though a credit's role or a work's
 * medium may be one that it doesn't.
 */
export interface ReceivedNeighborhood {
  readonly attributes: Neighborhood['attributes'];
  readonly edges: readonly NeighborhoodEdge[];
  readonly nodes: readonly KnownNode[];
  readonly options: Neighborhood['options'];
}

/**
 * A person, as this page receives them: an alias may be of a kind that the page
 * doesn't know.
 */
export type ReceivedPerson = Received<Person>;

type ReceivedEdge = Received<NeighborhoodEdge>;
type ReceivedNode = Received<Neighborhood>['nodes'][number];

/**
 * The part of the graph around a person: the characters they voiced, everyone
 * credited as those characters, and the productions and works of those credits.
 * It leaves out the kinds of node and edge that this page doesn't know, with
 * every edge of such a node.
 */
export async function fetchNeighborhood(
  id: string,
): Promise<ReceivedNeighborhood> {
  const neighborhood = await getFromApi(
    `/v1/people/${encodeURIComponent(id)}/neighborhood`,
    neighborhoodSchema,
  );
  const nodes = neighborhood.nodes.filter((node) => isKnownNode(node));
  const keys = new Set(nodes.map(({ key }) => key));
  const edges = neighborhood.edges
    .filter((edge) => isKnownEdge(edge))
    .filter(({ source, target }) => keys.has(source) && keys.has(target));
  return { ...neighborhood, edges, nodes };
}

/** A person from the catalog. */
export async function fetchPerson(id: string): Promise<ReceivedPerson> {
  return await getFromApi(`/v1/people/${encodeURIComponent(id)}`, personSchema);
}

function isKnownEdge(edge: ReceivedEdge): edge is NeighborhoodEdge {
  return edge.attributes.kind !== undefined;
}

function isKnownNode(node: ReceivedNode): node is KnownNode {
  return node.attributes !== undefined;
}
