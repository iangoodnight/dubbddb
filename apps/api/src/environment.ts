import type { ReadonlyDeep } from '@dubbddb/contracts';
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

/** How much the API logs: one of pino's levels, from `LOG_LEVEL`. */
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
const variablesSchema = z
  .object({
    // The API's own origin, as browsers reach it, such as
    // https://api.dubbddb.com: where GitHub and Discord send people back after
    // they sign in (ADR 0016).
    API_URL: optional(z.url()),
    // The secret that signs session cookies and keys the hashes of sign-in
    // codes and addresses. The API serves accounts only with it.
    AUTH_SECRET: optional(z.string().min(minimumSecretLength)),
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
    // Each sign-in provider's OAuth app, which signs in through it only when
    // both are set.
    DISCORD_CLIENT_ID: optional(z.string()),
    DISCORD_CLIENT_SECRET: optional(z.string()),
    GITHUB_CLIENT_ID: optional(z.string()),
    GITHUB_CLIENT_SECRET: optional(z.string()),
    HOST: z.string().min(1).default('127.0.0.1'),
    LOG_LEVEL: z.enum(logLevels).default('info'),
    // Who the API's email comes from, such as `dubbddb <no-reply@dubbddb.com>`
    // (ADR 0024).
    MAIL_FROM: optional(z.string()),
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
    // `invitation` during the beta, when a first sign-in needs an invitation,
    // and `open` from the release candidate (ADR 0016).
    SIGNUPS: z.enum(['invitation', 'open']).default('invitation'),
    // Where the API sends email over SMTP: Mailpit in development, and
    // Proton's submission server, which takes a username and an SMTP token, in
    // staging and production (ADR 0024).
    SMTP_HOST: optional(z.string()),
    SMTP_PASSWORD: optional(z.string()),
    SMTP_PORT: z.coerce.number().int().min(1).max(highestPort).optional(),
    SMTP_USERNAME: optional(z.string()),
  })
  // A username without its token would send without signing in, which Proton
  // refuses only once there's mail to send.
  .refine(
    ({ SMTP_PASSWORD: password, SMTP_USERNAME: username }) =>
      (username === undefined) === (password === undefined),
    {
      error: 'Set both SMTP_USERNAME and SMTP_PASSWORD, or neither.',
      path: ['SMTP_PASSWORD'],
    },
  );

type Variables = ReadonlyDeep<z.infer<typeof variablesSchema>>;

/**
 * What accounts need: the API's own address, the secret, and where email goes.
 * `undefined` when any of them is missing, as for the graph worker, which
 * serves no accounts.
 */
function accountsOf(variables: Variables) {
  const {
    API_URL: apiUrl,
    AUTH_SECRET: secret,
    MAIL_FROM: from,
    SMTP_HOST: host,
    SMTP_PORT: port,
  } = variables;
  if (
    apiUrl === undefined ||
    secret === undefined ||
    from === undefined ||
    host === undefined ||
    port === undefined
  ) {
    return undefined;
  }
  return {
    apiUrl,
    mail: {
      from,
      host,
      password: variables.SMTP_PASSWORD,
      port,
      username: variables.SMTP_USERNAME,
    },
    providers: {
      discord: providerOf(
        variables.DISCORD_CLIENT_ID,
        variables.DISCORD_CLIENT_SECRET,
      ),
      github: providerOf(
        variables.GITHUB_CLIENT_ID,
        variables.GITHUB_CLIENT_SECRET,
      ),
    },
    secret,
    signups: variables.SIGNUPS,
  };
}

/** A provider's OAuth app, when both of its keys are set. */
function providerOf(
  clientId: string | undefined,
  clientSecret: string | undefined,
): undefined | { readonly clientId: string; readonly clientSecret: string } {
  return clientId === undefined || clientSecret === undefined
    ? undefined
    : { clientId, clientSecret };
}

const environmentSchema = variablesSchema.transform((variables) => ({
  accounts: accountsOf(variables),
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
export type Settings = ReadonlyDeep<z.infer<typeof environmentSchema>>;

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
