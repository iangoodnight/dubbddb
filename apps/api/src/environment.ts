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

/**
The port the API listens on when PORT isn't set.
*/
const defaultPort = 3_000;

/**
The highest TCP port.
*/
const highestPort = 65_535;

/**
The variables the API reads from its environment. `.env.example` sets them for
the local stack.
*/
const environmentSchema = z
  .object({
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
    PORT: z.coerce.number().int().min(1).max(highestPort).default(defaultPort),
    // Whether a proxy in front of the API, such as a load balancer, sets the
    // client's address in X-Forwarded-For.
    TRUST_PROXY: z.stringbool().default(false),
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
    port: variables.PORT,
    trustProxy: variables.TRUST_PROXY,
  }));

/**
The API's settings, read from the environment.
*/
export type Settings = z.infer<typeof environmentSchema>;

/**
Reads the API's settings from `environment`. Throws an error that lists every
missing or invalid variable.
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
