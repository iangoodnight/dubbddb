import { describe, expect, it } from 'vitest';

import { pagedList, wholeList } from '../lists.ts';

/** A list of 45 records, read 20 at a time. */
const list = { count: 45, limit: 20, path: '/v1/things' } as const;

describe('pagedList', () => {
  it.each([
    {
      links: { next: '/v1/things?limit=20&offset=20' },
      offset: 0,
      page: 'the first page',
    },
    {
      links: {
        next: '/v1/things?limit=20&offset=40',
        previous: '/v1/things?limit=20&offset=0',
      },
      offset: 20,
      page: 'a middle page',
    },
    {
      links: { previous: '/v1/things?limit=20&offset=20' },
      offset: 40,
      page: 'the last page',
    },
    {
      links: { previous: '/v1/things?limit=20&offset=25' },
      offset: 1_000,
      page: 'a page past the end, back to the last records',
    },
    {
      links: {
        next: '/v1/things?limit=20&offset=25',
        previous: '/v1/things?limit=20&offset=0',
      },
      offset: 5,
      page: 'a page that starts within the first, back to the start',
    },
  ])('links $page', ({ links, offset }) => {
    expect(pagedList(['a record'], { ...list, offset })).toStrictEqual({
      data: ['a record'],
      metadata: { links, resultset: { count: 45, limit: 20, offset } },
    });
  });

  it('links nothing after a last page that is full', () => {
    const { metadata } = pagedList([], { ...list, count: 40, offset: 20 });
    expect(metadata.links).not.toHaveProperty('next');
  });

  it('links nothing from an empty list', () => {
    const { metadata } = pagedList([], { ...list, count: 0, offset: 0 });
    expect(metadata.links).toStrictEqual({});
  });
});

describe('wholeList', () => {
  it('counts its records, and names no limit and no other page', () => {
    expect(wholeList(['one', 'two'])).toStrictEqual({
      data: ['one', 'two'],
      metadata: { links: {}, resultset: { count: 2, offset: 0 } },
    });
  });
});
