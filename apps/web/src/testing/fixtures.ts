import type {
  HttpStatus,
  Neighborhood,
  Person,
  Problem,
  ProblemCode,
} from '@dubbddb/contracts';
import { problemTypes } from '@dubbddb/contracts';

import type { ReceivedProblem } from '../lib/api-client.ts';

// Fictional people, characters, and works, as in the catalog's own fixtures.
// Wren voiced Juniper and Kestrel. Ada and Mika voiced Juniper too, in other
// versions of the same work.

export const ids = {
  ada: '01938a2c-0000-7000-8000-000000000003',
  adaAsJuniper: '01938a2c-0000-7000-8000-000000000043',
  juniper: '01938a2c-0000-7000-8000-000000000011',
  kestrel: '01938a2c-0000-7000-8000-000000000012',
  lanterns: '01938a2c-0000-7000-8000-000000000021',
  lanternsDub: '01938a2c-0000-7000-8000-000000000031',
  lanternsOriginal: '01938a2c-0000-7000-8000-000000000032',
  mika: '01938a2c-0000-7000-8000-000000000002',
  mikaAsJuniper: '01938a2c-0000-7000-8000-000000000044',
  skyward: '01938a2c-0000-7000-8000-000000000022',
  skywardDub: '01938a2c-0000-7000-8000-000000000033',
  wren: '01938a2c-0000-7000-8000-000000000001',
  wrenAsJuniper: '01938a2c-0000-7000-8000-000000000041',
  wrenAsKestrel: '01938a2c-0000-7000-8000-000000000042',
} as const;

export const wren: Person = {
  aliases: [
    { kind: 'native', language: 'ja', name: 'レン・キャロウェイ' },
    { kind: 'stage', language: 'en', name: 'W. Calloway' },
  ],
  id: ids.wren,
  name: 'Wren Calloway',
  nameLanguage: 'en',
};

type Edge = Neighborhood['edges'][number];

function credit(
  id: string,
  {
    character,
    person,
    production,
  }: Readonly<Record<'character' | 'person' | 'production', string>>,
): Edge[] {
  return [
    edge(id, 'as', character),
    edge(id, 'by', person),
    edge(id, 'in', production),
  ];
}

function edge(
  source: string,
  kind: Edge['attributes']['kind'],
  target: string,
): Edge {
  return { attributes: { kind }, key: `${source}:${kind}`, source, target };
}

export const wrenNeighborhood: Neighborhood = {
  attributes: {},
  edges: [
    ...credit(ids.wrenAsJuniper, {
      character: ids.juniper,
      person: ids.wren,
      production: ids.lanternsDub,
    }),
    ...credit(ids.wrenAsKestrel, {
      character: ids.kestrel,
      person: ids.wren,
      production: ids.skywardDub,
    }),
    ...credit(ids.adaAsJuniper, {
      character: ids.juniper,
      person: ids.ada,
      production: ids.lanternsDub,
    }),
    ...credit(ids.mikaAsJuniper, {
      character: ids.juniper,
      person: ids.mika,
      production: ids.lanternsOriginal,
    }),
    edge(ids.lanternsDub, 'of', ids.lanterns),
    edge(ids.lanternsOriginal, 'of', ids.lanterns),
    edge(ids.skywardDub, 'of', ids.skyward),
  ],
  nodes: [
    {
      attributes: { kind: 'person', name: 'Wren Calloway', nameLanguage: 'en' },
      key: ids.wren,
    },
    {
      attributes: {
        kind: 'person',
        name: 'Mika Haruno',
        nameLanguage: 'ja-Latn',
      },
      key: ids.mika,
    },
    {
      attributes: { kind: 'person', name: 'Ada Lindqvist', nameLanguage: 'en' },
      key: ids.ada,
    },
    {
      attributes: { kind: 'character', name: 'Kestrel', nameLanguage: 'en' },
      key: ids.kestrel,
    },
    {
      attributes: { kind: 'character', name: 'Juniper', nameLanguage: 'en' },
      key: ids.juniper,
    },
    {
      attributes: {
        kind: 'work',
        medium: 'anime',
        title: 'Lanterns of Hollow Bay',
        titleLanguage: 'en',
      },
      key: ids.lanterns,
    },
    {
      attributes: {
        kind: 'work',
        medium: 'anime',
        title: 'Skyward Tide',
        titleLanguage: 'en',
      },
      key: ids.skyward,
    },
    {
      attributes: {
        isOriginal: false,
        kind: 'production',
        language: 'en',
        name: 'English dub',
      },
      key: ids.lanternsDub,
    },
    {
      attributes: {
        isOriginal: true,
        kind: 'production',
        language: 'ja',
        name: 'Original',
      },
      key: ids.lanternsOriginal,
    },
    {
      attributes: {
        isOriginal: false,
        kind: 'production',
        language: 'en',
        name: 'English dub',
      },
      key: ids.skywardDub,
    },
    {
      attributes: { kind: 'credit', role: 'main' },
      key: ids.wrenAsJuniper,
    },
    {
      attributes: {
        creditedAs: 'W. Calloway',
        kind: 'credit',
        role: 'supporting',
      },
      key: ids.wrenAsKestrel,
    },
    {
      attributes: { kind: 'credit', role: 'supporting' },
      key: ids.adaAsJuniper,
    },
    {
      attributes: { kind: 'credit', role: 'main' },
      key: ids.mikaAsJuniper,
    },
  ],
  options: { allowSelfLoops: false, multi: false, type: 'directed' },
};

/**
 * A problem with `status` and a code that the web app doesn't know, as an API
 * newer than the page may send it.
 */
export function newerProblem(status: HttpStatus): ReceivedProblem {
  return {
    code: 'newer_than_the_page',
    detail: 'A problem newer than the page, for the test.',
    status,
    title: 'Newer than the page',
    type: '/problems/newer-than-the-page',
  };
}

/**
 * The problem the API sends for `code`, with a detail in English for
 * developers, which no page shows.
 */
export function problemFor(code: ProblemCode): Problem {
  const { status, title } = problemTypes[code];
  return {
    code,
    detail: `A ${code} problem, for the test.`,
    status,
    title,
    type: `/problems/${code.replaceAll('_', '-')}`,
  };
}
