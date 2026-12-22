import type { ReadonlyDeep } from '@dubbddb/contracts';
import { z } from 'zod';

/**
 * The fewest characters the forwarding secret may have: as many as 32 random
 * bytes in base64, which `openssl rand -base64 32` prints.
 */
const minimumSecretLength = 44;

/**
 * The variables the web server reads as it runs. Unlike `VITE_` variables, they
 * are never built into the code, so the secret stays out of the images and out
 * of the browser.
 */
const serverEnvironmentSchema = z
  .object({
    // The header in which the proxy in front of the web server, such as
    // Fly.io's, puts the address of each reader: `fly-client-ip` on Fly.io.
    CLIENT_ADDRESS_HEADER: z.string().min(1).toLowerCase().optional(),
    // Whether every page asks search engines not to index it.
    NOINDEX: z.stringbool().default(false),
    // The secret the web server sends to the API with the address of the
    // reader it renders a page for. The API has the same one.
    READER_FORWARDING_SECRET: z.string().min(minimumSecretLength).optional(),
  })
  .transform((variables) => ({
    clientAddressHeader: variables.CLIENT_ADDRESS_HEADER,
    forwardingSecret: variables.READER_FORWARDING_SECRET,
    noindex: variables.NOINDEX,
  }));

/** The web server's settings. */
export type ServerSettings = ReadonlyDeep<
  z.infer<typeof serverEnvironmentSchema>
>;

/**
 * Reads the web server's settings from `environment`. Throws an error that
 * lists every invalid variable.
 */
export function parseServerEnvironment(environment: unknown): ServerSettings {
  const result = serverEnvironmentSchema.safeParse(environment);
  if (!result.success) {
    throw new Error(
      `The web server's environment is invalid.\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}

/**
 * Reads the web server's settings from the environment of the process it runs
 * in. The app's types are the browser's, which have no `process`, so this finds
 * it on `globalThis` and checks its shape. Call it only on the server.
 */
export function readServerEnvironment(): ServerSettings {
  const nodeProcess: unknown = Reflect.get(globalThis, 'process');
  const { env } = z.object({ env: z.unknown() }).parse(nodeProcess);
  return parseServerEnvironment(env);
}
