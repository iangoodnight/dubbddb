/**
 * How long the tests let each database take to answer `GET /health`, in
 * milliseconds. More than the API's default, since other packages' tests start
 * their own databases at the same time.
 */
export const healthCheckTimeout = 20_000;

const failed = Promise.resolve(false);

/**
 * Load that `buildApp`'s app sheds from its first request, since a failing
 * external check puts it under pressure at once.
 */
export const overload = {
  /** An external health check that has already failed. */
  healthCheck: async (): Promise<boolean> => await failed,
  healthCheckInterval: 60_000,
};

/**
 * The keys that lead to a route's operation in the OpenAPI document, which
 * writes `/v1/people/:id` as `/v1/people/{id}`.
 */
export function operationKeys({
  method,
  url,
}: {
  readonly method: string;
  readonly url: string;
}): readonly string[] {
  return [
    'paths',
    url.replaceAll(/:(?<name>\w+)/gv, '{$<name>}'),
    method.toLowerCase(),
  ];
}
