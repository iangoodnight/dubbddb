import { describe, expect, it } from 'vitest';

import type { DrawingNode } from '../../../../lib/graph-drawing/graph.ts';

import { ids, wrenNeighborhood } from '../../../../testing/fixtures.ts';
import { drawNeighborhood, nodeColors } from '../graph.ts';

const { edges, nodes } = drawNeighborhood(wrenNeighborhood, ids.wren);

/**
The node drawn for `id`.
*/
function nodeFor(id: string): DrawingNode {
  const node = nodes.find((each) => each.id === id);
  if (node === undefined) {
    throw new Error(`The neighborhood has no node ${id}.`);
  }
  return node;
}

describe('drawNeighborhood', () => {
  it('has a node for each node of the neighborhood, and an edge for each edge', () => {
    expect(nodes.map(({ id }) => id)).toStrictEqual(
      wrenNeighborhood.nodes.map(({ key }) => key),
    );
    expect(edges.map(({ id }) => id)).toStrictEqual(
      wrenNeighborhood.edges.map(({ key }) => key),
    );
    expect(edges).toContainEqual(
      expect.objectContaining({
        source: ids.wrenAsJuniper,
        target: ids.juniper,
      }),
    );
  });

  it('labels each node with its name or title, except credits', () => {
    expect(nodeFor(ids.juniper).label).toBe('Juniper');
    expect(nodeFor(ids.lanterns).label).toBe('Lanterns of Hollow Bay');
    expect(nodeFor(ids.wrenAsJuniper).label).toBeUndefined();
  });

  it('colors each node by its kind', () => {
    expect(nodeFor(ids.juniper).color).toBe(nodeColors.character);
    expect(nodeFor(ids.lanternsDub).color).toBe(nodeColors.production);
  });

  it('draws the person in the center larger than anyone else', () => {
    expect(nodeFor(ids.wren).size).toBeGreaterThan(nodeFor(ids.ada).size);
  });

  it('lets the reader click every other person, to open their page', () => {
    expect(nodeFor(ids.ada).isClickable).toBe(true);
    expect(nodeFor(ids.wren).isClickable).toBe(false);
    expect(nodeFor(ids.juniper).isClickable).toBe(false);
  });
});
