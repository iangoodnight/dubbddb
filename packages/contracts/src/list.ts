import { z } from 'zod';

import type { ReadonlyDeep } from './readonly.ts';

/** How many records a page holds: unless the request says, and at most. */
const pageLimit = { default: 20, max: 100 } as const;

/** The query of a paged list: which of its records to answer. */
export const pageQuerySchema = z.strictObject({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(pageLimit.max)
    .default(pageLimit.default)
    .meta({
      description: 'The most records to answer.',
      examples: [pageLimit.default],
    }),
  offset: z.coerce
    .number()
    .int()
    .min(0)
    .default(0)
    .meta({
      description: 'How many records to skip, from the start of the list.',
      examples: [0],
    }),
});

/** Which records of a paged list a request asks for. */
export type PageQuery = ReadonlyDeep<z.infer<typeof pageQuerySchema>>;

const listMetadataSchema = z
  .object({
    links: z
      .object({
        next: z
          .string()
          .optional()
          .meta({
            description:
              'The next page, relative to the API’s address. Missing on the last page.',
            examples: ['/v1/accounts?limit=20&offset=40'],
          }),
        previous: z
          .string()
          .optional()
          .meta({
            description:
              'The previous page, relative to the API’s address. Missing on the first page.',
            examples: ['/v1/accounts?limit=20&offset=0'],
          }),
      })
      .meta({ description: 'The pages beside this one.' }),
    resultset: z
      .object({
        count: z
          .int()
          .min(0)
          .meta({
            description: 'How many records the list has, across all its pages.',
            examples: [pageLimit.max],
          }),
        limit: z
          .int()
          .min(1)
          .optional()
          .meta({
            description:
              'The most records this page could hold. Missing when the list isn’t paged.',
            examples: [pageLimit.default],
          }),
        offset: z
          .int()
          .min(0)
          .meta({
            description: 'How many records come before this page’s first.',
            examples: [pageLimit.default],
          }),
      })
      .meta({ description: 'Where these records sit in the whole list.' }),
  })
  .meta({ description: 'What a list says of itself.', id: 'ListMetadata' });

/** A list of `Item`, as the API answers one. */
export interface List<Item> {
  readonly data: readonly Item[];
  readonly metadata: ReadonlyDeep<z.infer<typeof listMetadataSchema>>;
}

/**
 * The body of every list: its records under `data`, and under `metadata` how
 * many there are and where its other pages are. `id` names the list in the
 * OpenAPI document.
 */
export function listSchema<Item extends z.ZodType>(
  itemSchema: Item,
  { description, id }: { readonly description: string; readonly id: string },
): z.ZodObject<{
  data: z.ZodArray<Item>;
  metadata: typeof listMetadataSchema;
}> {
  return z
    .object({ data: z.array(itemSchema), metadata: listMetadataSchema })
    .meta({ description, id });
}
