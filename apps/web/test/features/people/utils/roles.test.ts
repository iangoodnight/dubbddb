import { describe, expect, it } from 'vitest';

import { rolesOf } from '../../../../src/features/people/utils/roles.ts';
import { ids, wrenNeighborhood } from '../../../support/fixtures.ts';

describe('rolesOf', () => {
  const roles = rolesOf(wrenNeighborhood, ids.wren, 'en');

  it('lists the characters the person voiced, by name', () => {
    expect(roles.map(({ character }) => character)).toStrictEqual([
      { id: ids.juniper, language: 'en', name: 'Juniper' },
      { id: ids.kestrel, language: 'en', name: 'Kestrel' },
    ]);
  });

  it("puts the person's own credits first, then the rest by work, production, and person", () => {
    expect(roles[0]?.credits.map(({ id }) => id)).toStrictEqual([
      ids.wrenAsJuniper,
      ids.adaAsJuniper,
      ids.mikaAsJuniper,
    ]);
  });

  it('describes each credit with its names and their languages', () => {
    expect(roles[1]?.credits).toStrictEqual([
      {
        creditedAs: 'W. Calloway',
        id: ids.wrenAsKestrel,
        person: { id: ids.wren, language: 'en', name: 'Wren Calloway' },
        production: { id: ids.skywardDub, language: 'en', name: 'English dub' },
        role: 'supporting',
        work: { id: ids.skyward, language: 'en', name: 'Skyward Tide' },
      },
    ]);
  });

  it('has no roles for a person without credits', () => {
    expect(rolesOf(wrenNeighborhood, ids.lanterns, 'en')).toStrictEqual([]);
  });

  it('rejects a credit whose edge leads nowhere', () => {
    const broken = {
      ...wrenNeighborhood,
      edges: wrenNeighborhood.edges.filter(
        ({ key }) => key !== `${ids.wrenAsKestrel}:in`,
      ),
    };
    expect(() => rolesOf(broken, ids.wren, 'en')).toThrow(
      `The neighborhood has no production where the in edge from ${ids.wrenAsKestrel} leads.`,
    );
  });

  it('rejects an edge that leads to the wrong kind of node', () => {
    const broken = {
      ...wrenNeighborhood,
      edges: wrenNeighborhood.edges.map((edge) =>
        edge.key === `${ids.wrenAsKestrel}:as`
          ? { ...edge, target: ids.ada }
          : edge,
      ),
    };
    expect(() => rolesOf(broken, ids.wren, 'en')).toThrow(
      `The neighborhood has no character where the as edge from ${ids.wrenAsKestrel} leads.`,
    );
  });
});
