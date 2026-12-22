import type { ReadonlyDeep } from '@dubbddb/contracts';
import { z } from 'zod';

/**
 * `schema`, or nothing: an unset variable, or one set to nothing, as a build
 * argument that a build doesn't pass is.
 */
function optional<Schema extends z.ZodType<string>>(schema: Schema) {
  return z.preprocess(
    (value) => (value === '' ? undefined : value),
    schema.optional(),
  );
}

/**
 * The variables the web app reads. Vite builds them into the code for the
 * server and the browser alike, so only names that start with `VITE_` reach it,
 * and `.env.example` sets them for the local stack.
 */
const environmentSchema = z
  .object({
    // The API's address, without a trailing path.
    VITE_API_URL: z.url({ protocol: /^https?$/v }),
    // The Sentry project's key, where the web app reports its errors from the
    // server and the browser (ADR 0020). A key only lets a browser send
    // reports, so it can be built into the code. Unset, as in development and
    // the tests, the app reports nothing.
    VITE_SENTRY_DSN: optional(z.url()),
    // The environment its reports are tagged with: staging or production.
    VITE_SENTRY_ENVIRONMENT: optional(z.string()),
    // The release they're tagged with, which its source maps belong to.
    VITE_SENTRY_RELEASE: optional(z.string()),
  })
  .transform((variables) => ({
    apiUrl: variables.VITE_API_URL,
    monitoring: {
      dsn: variables.VITE_SENTRY_DSN,
      environment: variables.VITE_SENTRY_ENVIRONMENT,
      release: variables.VITE_SENTRY_RELEASE,
    },
  }));

/** The web app's settings. */
export type Settings = ReadonlyDeep<z.infer<typeof environmentSchema>>;

/**
 * Reads the web app's settings from `environment`. Throws an error that lists
 * every missing or invalid variable.
 */
export function parseEnvironment(environment: unknown): Settings {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    throw new Error(
      `The web app's environment is invalid. .env.example shows each variable.\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
