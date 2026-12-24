import type { List, PageQuery } from '@dubbddb/contracts';

/**
 * A page of a list, linked to the pages before and after it. `count` is how
 * many records the list has across all its pages, and `path` the list's own,
 * which the links lead back to.
 */
export function pagedList<Item>(
  data: readonly Item[],
  {
    count,
    limit,
    offset,
    path,
  }: PageQuery & { readonly count: number; readonly path: string },
): List<Item> {
  const linkTo = (start: number): string =>
    `${path}?limit=${String(limit)}&offset=${String(start)}`;
  const nextOffset = offset + limit;
  // From past the list's end, the previous page is its last records.
  const previousOffset = Math.max(0, Math.min(offset, count) - limit);
  return {
    data,
    metadata: {
      links: {
        ...(nextOffset < count && { next: linkTo(nextOffset) }),
        ...(offset > 0 && { previous: linkTo(previousOffset) }),
      },
      resultset: { count, limit, offset },
    },
  };
}

/** A list short enough to answer whole, in the same envelope as a page. */
export function wholeList<Item>(data: readonly Item[]): List<Item> {
  return {
    data,
    metadata: { links: {}, resultset: { count: data.length, offset: 0 } },
  };
}
