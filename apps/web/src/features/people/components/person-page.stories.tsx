import { expect, within } from 'storybook/test';

import preview from '../../../../.storybook/preview.tsx';
import { ids, wren, wrenNeighborhood } from '../../../testing/fixtures.ts';
import { graphDrawn } from '../../../testing/graph.ts';

import { PersonPage } from './person-page.tsx';

const meta = preview.meta({
  component: PersonPage,
  parameters: {
    // Chromatic compares the page around the graph, but not the graph's
    // drawing area (`role="img"`): Sigma draws it in WebGL, whose pixels differ
    // from one GPU and driver to the next (ADR 0022).
    chromatic: { ignoreSelectors: ['[role="img"]'] },
    layout: 'fullscreen',
  },
  title: 'Features/People/PersonPage',
});

/**
 * A person who voiced two characters: their other names, the graph, and each
 * character's credits, with the person's own credit in bold and a credit under
 * another name.
 */
export const WithRoles = meta.story({
  args: { neighborhood: wrenNeighborhood, person: wren },
  play: async ({ canvasElement }) => {
    await graphDrawn(canvasElement);
    // The other names read as drawn the way their text does. The layout can
    // drop the spaces around the word that joins them, and `innerText`
    // follows the layout.
    const otherNames = within(canvasElement).getByRole('definition');
    // eslint-disable-next-line unicorn/prefer-dom-node-text-content -- Only innerText follows the layout, which is what this compares.
    await expect(otherNames.innerText).toBe(otherNames.textContent);
  },
});

/** A person the catalog knows by one name, whose page lists no other names. */
export const WithoutOtherNames = meta.story({
  args: { neighborhood: wrenNeighborhood, person: { ...wren, aliases: [] } },
  play: async ({ canvasElement }) => {
    await graphDrawn(canvasElement);
  },
});

/** A person with no credits yet, whose page says so, and has no graph. */
export const WithoutRoles = meta.story({
  args: {
    neighborhood: {
      ...wrenNeighborhood,
      edges: [],
      nodes: wrenNeighborhood.nodes.filter(({ key }) => key === ids.wren),
    },
    person: wren,
  },
});
