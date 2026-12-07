import { z } from 'zod';

/**
The variables the web app reads. Vite builds them into the code for the server
and the browser alike, so only names that start with `VITE_` reach it, and
`.env.example` sets them for the local stack.
*/
const environmentSchema = z
  .object({
    // The API's address, without a trailing path.
    VITE_API_URL: z.url({ protocol: /^https?$/v }),
  })
  .transform((variables) => ({ apiUrl: variables.VITE_API_URL }));

/**
The web app's settings.
*/
export type Settings = z.infer<typeof environmentSchema>;

/**
Reads the web app's settings from `environment`. Throws an error that lists
every missing or invalid variable.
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
