import preview from '../../../../.storybook/preview.tsx';
import { Box } from '../../../components/ui/layout.ts';
import { ids, wrenNeighborhood } from '../../../testing/fixtures.ts';
import { graphDrawn } from '../../../testing/graph.ts';

import { NeighborhoodGraph } from './neighborhood-graph.tsx';

const meta = preview.meta({
  component: NeighborhoodGraph,
  // The graph fills its container, which the page gives a height.
  decorators: [
    (Story) => (
      <Box height="28rem">
        <Story />
      </Box>
    ),
  ],
  // Sigma draws the graph in WebGL, whose pixels differ from one GPU and driver
  // to the next, so Chromatic doesn't snapshot these stories, which stay smoke
  // tests (ADR 0022).
  parameters: { chromatic: { disableSnapshot: true } },
  title: 'Features/People/NeighborhoodGraph',
});

/**
 * A person's neighborhood, drawn with Sigma in WebGL. The preview asks for less
 * motion and repeats Math.random's numbers, so the graph is laid out at once,
 * with its nodes in the same places every time.
 */
export const Default = meta.story({
  args: { neighborhood: wrenNeighborhood, personId: ids.wren },
  play: async ({ canvasElement }) => {
    await graphDrawn(canvasElement);
  },
});
