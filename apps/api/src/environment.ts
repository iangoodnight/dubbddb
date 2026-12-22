import { z } from 'zod';

const logLevels = [
  'debug',
  'error',
  'fatal',
  'info',
  'silent',
  'trace',
  'warn',
] as const;

export type LogLevel = (typeof logLevels)[number];

/** The port the API listens on when PORT isn't set. */
const defaultPort = 3_000;

/** The highest TCP port. */
const highestPort = 65_535;

/**
 * The fewest characters a shared secret may have: as many as 32 random bytes in
 * base64, which `openssl rand -base64 32` prints.
 */
const minimumSecretLength = 44;

/** `schema`, or nothing: an unset variable, or one set to nothing. */
function optional<Schema extends z.ZodType<string>>(schema: Schema) {
  return z.preprocess(
    (value) => (value === '' ? undefined : value),
    schema.optional(),
  );
}

/**
 * The variables the API reads from its environment. `.env.example` sets them
 * for the local stack.
 */
const environmentSchema = z
  .object({
    // The header in which a proxy in front of the API, such as Fly.io's, puts
    // the address of each client: `fly-client-ip` on Fly.io. Unset, the rate
    // limit counts the address the API was connected from.
    CLIENT_ADDRESS_HEADER: z.string().min(1).toLowerCase().optional(),
    // Present when a build knows the commit it came from.
    COMMIT_SHA: z.string().min(1).optional(),
    // Origins whose pages may call the API, separated by commas.
    CORS_ORIGINS: z.string().default('http://localhost:5173'),
    // The most connections the API holds open to Postgres. node-postgres's
    // default, 10, when unset.
    DATABASE_POOL_SIZE: z.coerce.number().int().min(1).optional(),
    DATABASE_URL: z.url(),
    HOST: z.string().min(1).default('127.0.0.1'),
    LOG_LEVEL: z.enum(logLevels).default('info'),
    NEO4J_PASSWORD: z.string().min(1),
    NEO4J_URI: z.url(),
    NEO4J_USERNAME: z.string().min(1),
    // Whether every response asks search engines not to index it.
    NOINDEX: z.stringbool().default(false),
    PORT: z.coerce.number().int().min(1).max(highestPort).default(defaultPort),
    // The secret the web server sends with the address of the reader it
    // renders a page for, so the rate limit counts that reader. The web server
    // has the same one. Unset, the API ignores addresses passed along.
    READER_FORWARDING_SECRET: z.string().min(minimumSecretLength).optional(),
    // The Sentry project's key, where the API reports its errors (ADR 0020).
    // Unset, as in development and the tests, it reports nothing.
    SENTRY_DSN: optional(z.url()),
    // The environment its reports are tagged with: staging or production.
    SENTRY_ENVIRONMENT: optional(z.string()),
  })
  .transform((variables) => ({
    commit: variables.COMMIT_SHA,
    corsOrigins: variables.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ''),
    databasePoolSize: variables.DATABASE_POOL_SIZE,
    databaseUrl: variables.DATABASE_URL,
    graph: {
      password: variables.NEO4J_PASSWORD,
      url: variables.NEO4J_URI,
      username: variables.NEO4J_USERNAME,
    },
    host: variables.HOST,
    logLevel: variables.LOG_LEVEL,
    monitoring: {
      dsn: variables.SENTRY_DSN,
      environment: variables.SENTRY_ENVIRONMENT,
    },
    noindex: variables.NOINDEX,
    port: variables.PORT,
    readers: {
      clientAddressHeader: variables.CLIENT_ADDRESS_HEADER,
      forwardingSecret: variables.READER_FORWARDING_SECRET,
    },
  }));

/** The API's settings, read from the environment. */
export type Settings = z.infer<typeof environmentSchema>;

/**
 * Reads the API's settings from `environment`. Throws an error that lists every
 * missing or invalid variable.
 */
export function parseEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
): Settings {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    throw new Error(
      `The API's environment isn't valid:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
