import { ClientOnly } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';

import { Card } from '../../../components/ui/card.ts';
import { Box, Flex } from '../../../components/ui/layout.ts';
import { Text } from '../../../components/ui/typography.ts';
import { m } from '../../../lib/paraglide/messages.js';
import type { ReceivedNeighborhood } from '../api/person.ts';
import type { NodeKind } from '../utils/graph.ts';
import { nodeColors } from '../utils/graph.ts';

// Sigma and the layout load with the graph, after the page hydrates, so the
// server's HTML and the page's first script don't carry them.
const NeighborhoodGraph = lazy(async () => {
  const { NeighborhoodGraph: graph } = await import('./neighborhood-graph.tsx');
  return { default: graph };
});

const legend: readonly (readonly [NodeKind, () => string])[] = [
  ['person', m.legendPerson],
  ['character', m.legendCharacter],
  ['credit', m.legendCredit],
  ['production', m.legendProduction],
  ['work', m.legendWork],
];

/**
 * The graph of a person's neighborhood, with a legend for its colors. The
 * server renders a placeholder of the same size, and the browser draws the
 * graph in its place. For screen readers it is one image, and the tables on the
 * page hold the same credits as text.
 */
export function GraphSection({
  name,
  neighborhood,
  personId,
}: {
  /** The person's name, which the graph's label for screen readers gives. */
  readonly name: string;
  /** The part of the graph around the person, as their page has it. */
  readonly neighborhood: ReceivedNeighborhood;
  /** The id of the person at the graph's center. */
  readonly personId: string;
}): React.JSX.Element {
  const placeholder = (
    <Flex align="center" height="100%" justify="center">
      <Text color="gray">{m.graphLoading()}</Text>
    </Flex>
  );
  return (
    <Box mt="6">
      <Card size="1">
        {/* eslint-disable-next-line jsx-a11y-x/prefer-tag-over-role -- Sigma draws the graph on canvases inside this box, which an <img> can't hold, and role="img" with its label names the picture they make. */}
        <Box aria-label={m.graphLabel({ name })} height="28rem" role="img">
          <ClientOnly fallback={placeholder}>
            <Suspense fallback={placeholder}>
              <NeighborhoodGraph
                neighborhood={neighborhood}
                personId={personId}
              />
            </Suspense>
          </ClientOnly>
        </Box>
      </Card>
      <Flex asChild gap="4" mt="2" wrap="wrap">
        <ul aria-label={m.graphLegend()}>
          {legend.map(([kind, label]) => (
            <Flex align="center" asChild gap="1" key={kind}>
              <li>
                <span
                  aria-hidden="true"
                  style={{
                    backgroundColor: nodeColors[kind],
                    borderRadius: '50%',
                    display: 'inline-block',
                    height: '0.75rem',
                    width: '0.75rem',
                  }}
                />
                <Text size="2">{label()}</Text>
              </li>
            </Flex>
          ))}
        </ul>
      </Flex>
    </Box>
  );
}
