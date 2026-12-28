/**
 * How long the tests let each database take to answer `GET /health`, in
 * milliseconds. More than the API's default, since other packages' tests start
 * their own databases at the same time.
 */
export const healthCheckTimeout = 20_000;

/**
 * A `shedLoadAfter` that an app is past from its first request, since an event
 * loop is never behind for less than 0 ms.
 */
export const overload = -1;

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
