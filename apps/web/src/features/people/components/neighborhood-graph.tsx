import type { Neighborhood } from '@dubbddb/contracts';

import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';

import { GraphDrawing } from '../../../lib/graph-drawing/graph-drawing.tsx';
import { drawNeighborhood } from '../utils/graph.ts';

/**
A person's neighborhood, drawn as a graph with the person in the center.
Clicking another person opens their page.

It draws only in the browser, so the page loads it after hydration.
*/
export function NeighborhoodGraph({
  neighborhood,
  personId,
}: {
  readonly neighborhood: Neighborhood;
  readonly personId: string;
}): React.JSX.Element {
  const navigate = useNavigate();
  const { edges, nodes } = useMemo(
    () => drawNeighborhood(neighborhood, personId),
    [neighborhood, personId],
  );
  return (
    <GraphDrawing
      edges={edges}
      nodes={nodes}
      onNodeClick={(id) => {
        void navigate({ params: { id }, to: '/people/$id' });
      }}
    />
  );
}
