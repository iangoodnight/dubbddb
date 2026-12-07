import { describe, expect, it } from 'vitest';

import {
  buildGraph,
  nodeColors,
} from '../../../../src/features/people/utils/graph.ts';
import { ids, wrenNeighborhood } from '../../../support/fixtures.ts';

describe('buildGraph', () => {
  const graph = buildGraph(wrenNeighborhood, ids.wren);

  it('has a node for each node of the neighborhood, and an edge for each edge', () => {
    expect(graph.order).toBe(wrenNeighborhood.nodes.length);
    expect(graph.size).toBe(wrenNeighborhood.edges.length);
    expect(graph.hasDirectedEdge(ids.wrenAsJuniper, ids.juniper)).toBe(true);
  });

  it('labels each node with its name or title, except credits', () => {
    expect(graph.getNodeAttribute(ids.juniper, 'label')).toBe('Juniper');
    expect(graph.getNodeAttribute(ids.lanterns, 'label')).toBe(
      'Lanterns of Hollow Bay',
    );
    expect(graph.getNodeAttribute(ids.wrenAsJuniper, 'label')).toBeUndefined();
  });

  it('colors each node by its kind', () => {
    expect(graph.getNodeAttribute(ids.juniper, 'color')).toBe(
      nodeColors.character,
    );
    expect(graph.getNodeAttribute(ids.lanternsDub, 'color')).toBe(
      nodeColors.production,
    );
  });

  it('draws the person in the center larger than anyone else', () => {
    expect(graph.getNodeAttribute(ids.wren, 'size')).toBeGreaterThan(
      graph.getNodeAttribute(ids.ada, 'size'),
    );
  });

  it('links every other person to their page', () => {
    expect(graph.getNodeAttribute(ids.ada, 'isLink')).toBe(true);
    expect(graph.getNodeAttribute(ids.wren, 'isLink')).toBe(false);
    expect(graph.getNodeAttribute(ids.juniper, 'isLink')).toBe(false);
  });

  it('places every node somewhere for the layout to move', () => {
    expect(
      graph.everyNode(
        (_node, { x, y }) => Number.isFinite(x) && Number.isFinite(y),
      ),
    ).toBe(true);
  });
});
