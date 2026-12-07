import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PersonPage } from '../../../../src/features/people/components/person-page.tsx';
import { m } from '../../../../src/lib/paraglide/messages.js';
import { ids, wren, wrenNeighborhood } from '../../../support/fixtures.ts';
import { renderPage } from '../../../support/render.tsx';

// Sigma draws with WebGL, which jsdom lacks, so a stand-in takes its place.
vi.mock(
  '../../../../src/features/people/components/neighborhood-graph.tsx',
  () => ({
    NeighborhoodGraph: () => <p>The graph</p>,
  }),
);

describe('the person page', () => {
  it("names the person in its main heading, in the name's language", async () => {
    renderPage(<PersonPage neighborhood={wrenNeighborhood} person={wren} />);
    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Wren Calloway',
    });
    expect(heading).toHaveAttribute('lang', 'en');
  });

  it('lists their other names, each in its language', async () => {
    renderPage(<PersonPage neighborhood={wrenNeighborhood} person={wren} />);
    expect(await screen.findByText(m.personOtherNames())).toBeInTheDocument();
    expect(screen.getByText('レン・キャロウェイ')).toHaveAttribute(
      'lang',
      'ja',
    );
  });

  it('has a section for each character they voiced', async () => {
    renderPage(<PersonPage neighborhood={wrenNeighborhood} person={wren} />);
    await screen.findByRole('heading', { level: 1 });
    expect(
      screen
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toStrictEqual(['Juniper', 'Kestrel']);
  });

  it('shows every credit as the character in a table', async () => {
    renderPage(<PersonPage neighborhood={wrenNeighborhood} person={wren} />);
    const juniper = await screen.findByRole('region', { name: 'Juniper' });
    const table = within(juniper).getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toStrictEqual([
      m.creditPerson(),
      m.creditWork(),
      m.creditProduction(),
      m.creditRole(),
    ]);
    expect(
      within(table)
        .getAllByRole('row')
        .slice(1)
        .map((row) => [
          within(row).getByRole('rowheader').textContent,
          ...within(row)
            .getAllByRole('cell')
            .map((cell) => cell.textContent),
        ]),
    ).toStrictEqual([
      ['Wren Calloway', 'Lanterns of Hollow Bay', 'English dub', m.roleMain()],
      [
        'Ada Lindqvist',
        'Lanterns of Hollow Bay',
        'English dub',
        m.roleSupporting(),
      ],
      ['Mika Haruno', 'Lanterns of Hollow Bay', 'Original', m.roleMain()],
    ]);
    expect(within(table).getByText('Original')).toHaveAttribute('lang', 'ja');
  });

  it('says when a production credits the person under another name', async () => {
    renderPage(<PersonPage neighborhood={wrenNeighborhood} person={wren} />);
    expect(
      await screen.findByText(m.creditCreditedAs({ name: 'W. Calloway' })),
    ).toBeInTheDocument();
  });

  it('says so when the catalog has no roles for them', async () => {
    const alone = {
      ...wrenNeighborhood,
      edges: [],
      nodes: wrenNeighborhood.nodes.filter(({ key }) => key === ids.wren),
    };
    renderPage(<PersonPage neighborhood={alone} person={wren} />);
    expect(await screen.findByText(m.personNoRoles())).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('links everyone else in the tables to their own page', async () => {
    renderPage(<PersonPage neighborhood={wrenNeighborhood} person={wren} />);
    expect(
      await screen.findByRole('link', { name: 'Ada Lindqvist' }),
    ).toHaveAttribute('href', `/people/${ids.ada}`);
    expect(screen.getByRole('link', { name: 'Mika Haruno' })).toHaveAttribute(
      'lang',
      'ja-Latn',
    );
    expect(screen.queryByRole('link', { name: 'Wren Calloway' })).toBeNull();
  });

  it('draws the graph of their roles', async () => {
    renderPage(<PersonPage neighborhood={wrenNeighborhood} person={wren} />);
    expect(
      await screen.findByRole('img', {
        name: m.graphLabel({ name: 'Wren Calloway' }),
      }),
    ).toBeInTheDocument();
  });
});
