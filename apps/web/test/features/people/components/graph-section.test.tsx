import { Theme } from '@radix-ui/themes';
import { screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { GraphSection } from '../../../../src/features/people/components/graph-section.tsx';
import { m } from '../../../../src/lib/paraglide/messages.js';
import { ids, wrenNeighborhood } from '../../../support/fixtures.ts';
import { renderPage } from '../../../support/render.tsx';

// Sigma draws with WebGL, which jsdom lacks, so a stand-in takes its place.
// The end-to-end test draws the real graph in a browser.
vi.mock(
  '../../../../src/features/people/components/neighborhood-graph.tsx',
  () => ({
    NeighborhoodGraph: ({ personId }: { readonly personId: string }) => (
      <p>{`The graph around ${personId}`}</p>
    ),
  }),
);

function renderSection() {
  return renderPage(
    <GraphSection
      name="Wren Calloway"
      neighborhood={wrenNeighborhood}
      personId={ids.wren}
    />,
  );
}

describe('the graph section', () => {
  it('is one image for screen readers, named for the person', async () => {
    renderSection();
    expect(
      await screen.findByRole('img', {
        name: m.graphLabel({ name: 'Wren Calloway' }),
      }),
    ).toBeInTheDocument();
  });

  it('renders a placeholder on the server, where there is no WebGL', () => {
    const html = renderToString(
      <Theme>
        <GraphSection
          name="Wren Calloway"
          neighborhood={wrenNeighborhood}
          personId={ids.wren}
        />
      </Theme>,
    );
    expect(html).toContain(m.graphLoading());
    expect(html).not.toContain('The graph around');
  });

  it('draws the graph in the browser', async () => {
    renderSection();
    expect(
      await screen.findByText(`The graph around ${ids.wren}`),
    ).toBeInTheDocument();
  });

  it('has a legend for each kind of node', async () => {
    renderSection();
    const legend = await screen.findByRole('list', { name: m.graphLegend() });
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toStrictEqual([
      m.legendPerson(),
      m.legendCharacter(),
      m.legendCredit(),
      m.legendProduction(),
      m.legendWork(),
    ]);
  });
});
