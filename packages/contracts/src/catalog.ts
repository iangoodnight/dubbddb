import { z } from 'zod';

/** The longest name or title the catalog stores, in characters. */
const labelMaxLength = 300;

/**
 * A catalog row's id, a UUID. Postgres generates version 7 UUIDs, which sort by
 * creation time.
 */
export const idSchema = z.uuid();

/** A name or title: not empty, and no longer than the catalog stores. */
export const labelSchema = z.string().min(1).max(labelMaxLength);

/**
 * A BCP 47 language tag, in the form the catalog stores: a language, then an
 * optional script and region, such as `en`, `ja`, `ja-Latn`, or `pt-BR`.
 */
export const languageTagSchema = z
  .string()
  .regex(/^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/v);
