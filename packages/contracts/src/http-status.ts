/**
 * HTTP status codes by name: the codes RFC 9110 defines, apart from those it
 * lists as unused or deprecated (305, 306, and 418), plus the four from RFC
 * 6585 (428, 429, 431, and 511). Each name is its reason phrase from those
 * RFCs, in constant case. Like an enum, `HttpStatus` names both the values and
 * their type.
 */
export const HttpStatus = {
  ACCEPTED: 202,
  BAD_GATEWAY: 502,
  BAD_REQUEST: 400,
  CONFLICT: 409,
  CONTENT_TOO_LARGE: 413,
  CONTINUE: 100,
  CREATED: 201,
  EXPECTATION_FAILED: 417,
  FORBIDDEN: 403,
  FOUND: 302,
  GATEWAY_TIMEOUT: 504,
  GONE: 410,
  HTTP_VERSION_NOT_SUPPORTED: 505,
  INTERNAL_SERVER_ERROR: 500,
  LENGTH_REQUIRED: 411,
  METHOD_NOT_ALLOWED: 405,
  MISDIRECTED_REQUEST: 421,
  MOVED_PERMANENTLY: 301,
  MULTIPLE_CHOICES: 300,
  NETWORK_AUTHENTICATION_REQUIRED: 511,
  NO_CONTENT: 204,
  NON_AUTHORITATIVE_INFORMATION: 203,
  NOT_ACCEPTABLE: 406,
  NOT_FOUND: 404,
  NOT_IMPLEMENTED: 501,
  NOT_MODIFIED: 304,
  OK: 200,
  PARTIAL_CONTENT: 206,
  PAYMENT_REQUIRED: 402,
  PERMANENT_REDIRECT: 308,
  PRECONDITION_FAILED: 412,
  PRECONDITION_REQUIRED: 428,
  PROXY_AUTHENTICATION_REQUIRED: 407,
  RANGE_NOT_SATISFIABLE: 416,
  REQUEST_HEADER_FIELDS_TOO_LARGE: 431,
  REQUEST_TIMEOUT: 408,
  RESET_CONTENT: 205,
  SEE_OTHER: 303,
  SERVICE_UNAVAILABLE: 503,
  SWITCHING_PROTOCOLS: 101,
  TEMPORARY_REDIRECT: 307,
  TOO_MANY_REQUESTS: 429,
  UNAUTHORIZED: 401,
  UNPROCESSABLE_CONTENT: 422,
  UNSUPPORTED_MEDIA_TYPE: 415,
  UPGRADE_REQUIRED: 426,
  URI_TOO_LONG: 414,
} as const;

/** One of the status codes in `HttpStatus`. */
export type HttpStatus = (typeof HttpStatus)[keyof typeof HttpStatus];

/**
 * The classes of status codes, each named by its first digit (RFC 9110, section
 * 15).
 */
const StatusClass = {
  CLIENT_ERROR: 4,
  INFORMATIONAL: 1,
  REDIRECTION: 3,
  SERVER_ERROR: 5,
  SUCCESSFUL: 2,
} as const;

/** How many codes each class spans: 2xx is 200 to 299. */
const codesPerClass = 100;

/** Whether `status` is a 4xx client error. */
export function isClientError(status: number): boolean {
  return classOf(status) === StatusClass.CLIENT_ERROR;
}

/** Whether `status` is a 1xx informational response. */
export function isInformational(status: number): boolean {
  return classOf(status) === StatusClass.INFORMATIONAL;
}

/** Whether `status` is a 3xx redirection. */
export function isRedirection(status: number): boolean {
  return classOf(status) === StatusClass.REDIRECTION;
}

/** Whether `status` is a 5xx server error. */
export function isServerError(status: number): boolean {
  return classOf(status) === StatusClass.SERVER_ERROR;
}

/** Whether `status` is a 2xx success. */
export function isSuccessful(status: number): boolean {
  return classOf(status) === StatusClass.SUCCESSFUL;
}

/** The class of `status`, its first digit. */
function classOf(status: number): number {
  return Math.trunc(status / codesPerClass);
}
