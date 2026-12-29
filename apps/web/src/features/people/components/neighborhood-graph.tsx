import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';

import { GraphDrawing } from '../../../lib/graph-drawing/graph-drawing.tsx';
import type { ReceivedNeighborhood } from '../api/person.ts';
import { drawNeighborhood } from '../utils/graph.ts';

/**
 * A person's neighborhood, drawn as a graph with the person in the center.
 * Clicking another person opens their page.
 *
 * It draws only in the browser, so the page loads it after hydration.
 */
export function NeighborhoodGraph({
  neighborhood,
  personId,
}: {
  /** The part of the graph around the person, as their page has it. */
  readonly neighborhood: ReceivedNeighborhood;
  /** The id of the person at the graph's center. */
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
        navigate({ params: { id }, to: '/people/$id' });
      }}
    />
  );
}
