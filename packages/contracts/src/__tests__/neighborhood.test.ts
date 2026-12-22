import { describe, expect, it } from 'vitest';

import type { Neighborhood } from '../neighborhood.ts';
import { neighborhoodSchema } from '../neighborhood.ts';

const ids = {
  character: '0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a01',
  credit: '0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a02',
  person: '0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a03',
  production: '0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a04',
  work: '0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a05',
};

/**
 * One credit, with everything it names: a node of every kind, and an edge of
 * every kind.
 */
const neighborhood: Neighborhood = {
  attributes: {},
  edges: [
    {
      attributes: { kind: 'as' },
      key: `${ids.credit}:as`,
      source: ids.credit,
      target: ids.character,
    },
    {
      attributes: { kind: 'by' },
      key: `${ids.credit}:by`,
      source: ids.credit,
      target: ids.person,
    },
    {
      attributes: { kind: 'in' },
      key: `${ids.credit}:in`,
      source: ids.credit,
      target: ids.production,
    },
    {
      attributes: { kind: 'of' },
      key: `${ids.production}:of`,
      source: ids.production,
      target: ids.work,
    },
  ],
  nodes: [
    {
      attributes: {
        kind: 'character',
        name: 'Kaito Arashi',
        nameLanguage: 'ja-Latn',
      },
      key: ids.character,
    },
    {
      attributes: { creditedAs: 'W. Calloway', kind: 'credit', role: 'main' },
      key: ids.credit,
    },
    {
      attributes: { kind: 'person', name: 'Wren Calloway', nameLanguage: 'en' },
      key: ids.person,
    },
    {
      attributes: {
        isOriginal: false,
        kind: 'production',
        language: 'en',
        name: 'Brightline English dub',
      },
      key: ids.production,
    },
    {
      attributes: {
        kind: 'work',
        medium: 'anime',
        title: 'Starfall Academy',
        titleLanguage: 'en',
      },
      key: ids.work,
    },
  ],
  options: { allowSelfLoops: false, multi: false, type: 'directed' },
};

describe('neighborhoodSchema', () => {
  it('accepts a node of every kind and an edge of every kind', () => {
    expect(neighborhoodSchema.parse(neighborhood)).toStrictEqual(neighborhood);
  });

  it('accepts a credit without a credited name', () => {
    const uncredited: Neighborhood = {
      ...neighborhood,
      nodes: [
        { attributes: { kind: 'credit', role: 'main' }, key: ids.credit },
      ],
    };
    expect(neighborhoodSchema.parse(uncredited)).toStrictEqual(uncredited);
  });

  it("rejects a node whose attributes don't fit its kind", () => {
    const misfit = {
      ...neighborhood,
      nodes: [
        {
          attributes: { kind: 'work', name: 'Starfall Academy' },
          key: ids.work,
        },
      ],
    };
    expect(neighborhoodSchema.safeParse(misfit).success).toBe(false);
  });

  it('rejects a kind of edge that the graph has none of', () => {
    const misfit = {
      ...neighborhood,
      edges: [
        {
          attributes: { kind: 'with' },
          key: `${ids.credit}:with`,
          source: ids.credit,
          target: ids.person,
        },
      ],
    };
    expect(neighborhoodSchema.safeParse(misfit).success).toBe(false);
  });

  it.each([
    { allowSelfLoops: true, multi: false, type: 'directed' },
    { allowSelfLoops: false, multi: true, type: 'directed' },
    { allowSelfLoops: false, multi: false, type: 'undirected' },
  ])('rejects the options %o, which build a different graph', (options) => {
    expect(
      neighborhoodSchema.safeParse({ ...neighborhood, options }).success,
    ).toBe(false);
  });

  it('rejects a node key that is not a UUID', () => {
    const misfit = {
      ...neighborhood,
      nodes: [
        {
          attributes: {
            kind: 'person',
            name: 'Wren Calloway',
            nameLanguage: 'en',
          },
          key: 'wren',
        },
      ],
    };
    expect(neighborhoodSchema.safeParse(misfit).success).toBe(false);
  });
});
