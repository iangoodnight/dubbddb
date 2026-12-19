import preview from '../../../../.storybook/preview.tsx';
import { ids, wren, wrenNeighborhood } from '../../../testing/fixtures.ts';
import { graphDrawn } from '../../../testing/graph.ts';
import { GraphSection } from './graph-section.tsx';

const meta = preview.meta({
  component: GraphSection,
  title: 'Features/People/GraphSection',
});

/**
A person's neighborhood, which the browser draws in place of its placeholder
once the graph's code has loaded, with the legend for its colors.
*/
export const Default = meta.story({
  args: {
    name: wren.name,
    neighborhood: wrenNeighborhood,
    personId: ids.wren,
  },
  play: async ({ canvasElement }) => {
    await graphDrawn(canvasElement);
  },
});
