import { describe, expect, it } from 'vitest';

import type { DrawingEdge, DrawingNode } from '../graph.ts';
import { buildGraph } from '../graph.ts';

// A clickable node, and a smaller one without a label.
const nodes = [
  { color: '#3e63dd', id: 'a', isClickable: true, label: 'A', size: 2 },
  { color: '#8b8d98', id: 'b', isClickable: false, label: undefined, size: 1 },
] as const satisfies readonly DrawingNode[];

const edges = [
  { id: 'a-b', source: 'a', target: 'b' },
] as const satisfies readonly DrawingEdge[];

describe('buildGraph', () => {
  const graph = buildGraph(nodes, edges);

  it('has each node and edge, by its id', () => {
    expect(graph.nodes()).toStrictEqual(['a', 'b']);
    expect(graph.edges()).toStrictEqual(['a-b']);
    expect(graph.hasDirectedEdge('a', 'b')).toBe(true);
  });

  it('keeps how each node is drawn', () => {
    const [{ id, ...drawn }] = nodes;
    expect(graph.getNodeAttributes(id)).toMatchObject(drawn);
  });

  it('places every node somewhere for the layout to move', () => {
    expect(
      graph.everyNode(
        (_node, { x, y }) => Number.isFinite(x) && Number.isFinite(y),
      ),
    ).toBe(true);
  });
});
