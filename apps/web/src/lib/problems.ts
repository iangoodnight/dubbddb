import type { ProblemCode } from '@dubbddb/contracts';

import { ApiError } from './api-client.ts';
import { m } from './paraglide/messages.js';

/**
 * The message for each problem code this page knows. Codes that only a bug in
 * the web app could cause share the message for an unexpected error.
 */
const problemMessages = {
  content_too_large: m.problemUnexpected,
  forbidden: m.problemUnexpected,
  headers_too_large: m.problemUnexpected,
  internal_error: m.problemUnexpected,
  invalid_body: m.problemUnexpected,
  invalid_patch: m.problemUnexpected,
  invalid_request: m.problemUnexpected,
  method_not_allowed: m.problemUnexpected,
  not_found: m.problemNotFound,
  precondition_failed: m.problemUnexpected,
  public_name_taken: m.problemUnexpected,
  rate_limited: m.problemRateLimited,
  request_timeout: m.problemUnexpected,
  unauthenticated: m.problemUnexpected,
  unavailable: m.problemUnavailable,
  unsupported_media_type: m.problemUnexpected,
  unusable_invitation: m.problemUnexpected,
} as const satisfies Record<ProblemCode, () => string>;

/**
 * What to tell the reader about `error`: the message for its code when it's a
 * problem from the API, and the message for an unexpected error otherwise.
 */
export function problemMessage(error: unknown): string {
  return error instanceof ApiError
    ? problemMessages[error.code]()
    : m.problemUnexpected();
}

/**
 * The problems that come from what the reader asked for, not from a fault: an
 * entry that doesn't exist, and the reader's own rate limit.
 */
const expectedProblems: ReadonlySet<ProblemCode> = new Set([
  'not_found',
  'rate_limited',
]);

/**
 * Whether `error` points to a fault worth reporting (ADR 0020): anything but a
 * problem the reader's own request explains.
 */
export function isUnexpected(error: unknown): boolean {
  return !(error instanceof ApiError && expectedProblems.has(error.code));
}
