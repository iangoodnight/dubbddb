/**
 * How long the tests let each database take to answer `GET /health`, in
 * milliseconds. More than the API's default, since other packages' tests start
 * their own databases at the same time.
 */
export const healthCheckTimeout = 20_000;
