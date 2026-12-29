import type {
  DrawingEdge,
  DrawingNode,
} from '../../../lib/graph-drawing/graph.ts';
import type { KnownNode, ReceivedNeighborhood } from '../api/person.ts';

/** What a node of the neighborhood is. */
export type NodeKind = NodeAttributes['kind'];

type NodeAttributes = KnownNode['attributes'];

/**
 * The color of each kind of node: step 9 of a Radix color scale, which reads
 * against the light and the dark background alike.
 */
export const nodeColors = {
  character: '#d6409f',
  credit: '#8b8d98',
  person: '#3e63dd',
  production: '#f76b15',
  work: '#12a594',
} as const satisfies Record<NodeKind, string>;

// The page's person is drawn largest, and credits smallest, as junctions.
const nodeSizes = {
  center: 14,
  character: 8,
  credit: 3,
  person: 9,
  production: 6,
  work: 8,
} as const satisfies Record<'center' | NodeKind, number>;

/**
 * The neighborhood as nodes and edges to draw, with the person whose id is
 * `personId` in the center. Each node is colored by its kind. Credits have no
 * label, since they only join a person, a character, and a production, and
 * every person but the one in the center can be clicked, to open their page.
 */
export function drawNeighborhood(
  neighborhood: ReceivedNeighborhood,
  personId: string,
): {
  readonly edges: readonly DrawingEdge[];
  readonly nodes: readonly DrawingNode[];
} {
  return {
    edges: neighborhood.edges.map(({ key, source, target }) => ({
      id: key,
      source,
      target,
    })),
    nodes: neighborhood.nodes.map(({ attributes, key }) => ({
      color: nodeColors[attributes.kind],
      id: key,
      isClickable: attributes.kind === 'person' && key !== personId,
      label: labelOf(attributes),
      size: key === personId ? nodeSizes.center : nodeSizes[attributes.kind],
    })),
  };
}

function labelOf(attributes: NodeAttributes): string | undefined {
  if (attributes.kind === 'credit') {
    return undefined;
  }
  return attributes.kind === 'work' ? attributes.title : attributes.name;
}
