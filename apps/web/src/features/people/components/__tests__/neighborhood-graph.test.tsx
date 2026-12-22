import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ids, wrenNeighborhood } from '../../../../testing/fixtures.ts';
import { NeighborhoodGraph } from '../neighborhood-graph.tsx';

// Sigma draws with WebGL, which jsdom lacks, so a stand-in takes the drawing's
// place: it counts the nodes and edges it was given, and lists the nodes the
// reader can click as buttons. The end-to-end test draws the real graph.
vi.mock(import('../../../../lib/graph-drawing/graph-drawing.tsx'), () => ({
  GraphDrawing: ({ edges, nodes, onNodeClick }) => (
    <div>
      <p>{`${String(nodes.length)} nodes, ${String(edges.length)} edges`}</p>
      {nodes
        .filter(({ isClickable }) => isClickable)
        .map(({ id, label }) => (
          <button
            key={id}
            onClick={() => {
              onNodeClick(id);
            }}
            type="button"
          >
            {label}
          </button>
        ))}
    </div>
  ),
}));

/**
 * Renders the graph of Wren's neighborhood in a router that also has a page for
 * each person, and returns the router, to see where it goes.
 */
function renderGraph() {
  const root = createRootRoute();
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: root.addChildren([
      createRoute({
        component: () => (
          <NeighborhoodGraph
            neighborhood={wrenNeighborhood}
            personId={ids.wren}
          />
        ),
        getParentRoute: () => root,
        path: '/',
      }),
      createRoute({ getParentRoute: () => root, path: '/people/$id' }),
    ]),
  });
  render(<RouterProvider router={router} />);
  return router;
}

describe("a person's neighborhood graph", () => {
  it('draws every node and edge of the neighborhood', async () => {
    renderGraph();
    const { edges, nodes } = wrenNeighborhood;
    await expect(
      screen.findByText(
        `${String(nodes.length)} nodes, ${String(edges.length)} edges`,
      ),
    ).resolves.toBeInTheDocument();
  });

  it('lets the reader click every other person, and no one else', async () => {
    renderGraph();
    const buttons = await screen.findAllByRole('button');
    expect(buttons.map(({ textContent }) => textContent)).toStrictEqual([
      'Mika Haruno',
      'Ada Lindqvist',
    ]);
  });

  it("opens a person's page when the reader clicks them", async () => {
    const router = renderGraph();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Ada Lindqvist' }),
    );
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/people/${ids.ada}`);
    });
  });
});
