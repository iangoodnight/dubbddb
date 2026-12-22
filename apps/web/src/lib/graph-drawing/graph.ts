import Graph from 'graphology';

/** An edge to draw, from one node to another. */
export interface DrawingEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
}

/**
 * A node to draw: its id, how big, in what color, and with what label, if any,
 * and whether clicking it does anything.
 */
export interface DrawingNode {
  readonly color: string;
  readonly id: string;
  readonly isClickable: boolean;
  readonly label: string | undefined;
  readonly size: number;
}

/** What Sigma reads from each node: the node as given, and where it is. */
export interface NodeAttributes extends Omit<DrawingNode, 'id'> {
  readonly x: number;
  readonly y: number;
}

/**
 * The nodes and edges as a graphology graph for Sigma. Nodes start at random
 * positions, for the layout to move.
 */
export function buildGraph(
  nodes: readonly DrawingNode[],
  edges: readonly DrawingEdge[],
): Graph<NodeAttributes> {
  const graph = new Graph<NodeAttributes>({
    allowSelfLoops: false,
    multi: false,
    type: 'directed',
  });
  for (const { id, ...node } of nodes) {
    graph.addNode(id, { ...node, x: Math.random(), y: Math.random() });
  }
  for (const { id, source, target } of edges) {
    graph.addDirectedEdgeWithKey(id, source, target);
  }
  return graph;
}
