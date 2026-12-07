import type { Neighborhood } from '@dubbddb/contracts';

import Graph from 'graphology';

/**
How Sigma draws a node: where, how big, in what color, and with what label.
Credits have no label, since they only join a person, a character, and a
production. Every person but the one in the center links to their own page.
*/
export interface GraphNode {
  readonly color: string;
  readonly isLink: boolean;
  readonly kind: NodeKind;
  readonly label: string | undefined;
  readonly size: number;
  readonly x: number;
  readonly y: number;
}

/**
What a node of the neighborhood is.
*/
export type NodeKind = NodeAttributes['kind'];

type NodeAttributes = Neighborhood['nodes'][number]['attributes'];

/**
The color of each kind of node: step 9 of a Radix color scale, which reads
against the light and the dark background alike.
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
The neighborhood as a graphology graph for Sigma, with the person whose id is
`personId` in the center. Nodes start at random positions, for the layout to
move.
*/
export function buildGraph(
  neighborhood: Neighborhood,
  personId: string,
): Graph<GraphNode> {
  const graph = new Graph<GraphNode>({
    allowSelfLoops: false,
    multi: false,
    type: 'directed',
  });
  for (const { attributes, key } of neighborhood.nodes) {
    graph.addNode(key, {
      color: nodeColors[attributes.kind],
      isLink: attributes.kind === 'person' && key !== personId,
      kind: attributes.kind,
      label: labelOf(attributes),
      size: key === personId ? nodeSizes.center : nodeSizes[attributes.kind],
      x: Math.random(),
      y: Math.random(),
    });
  }
  for (const { key, source, target } of neighborhood.edges) {
    graph.addDirectedEdgeWithKey(key, source, target);
  }
  return graph;
}

function labelOf(attributes: NodeAttributes): string | undefined {
  switch (attributes.kind) {
    case 'character':
    case 'person':
    case 'production': {
      return attributes.name;
    }
    case 'credit': {
      return undefined;
    }
    case 'work': {
      return attributes.title;
    }
  }
}
