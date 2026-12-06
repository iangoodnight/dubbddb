import type { ProblemCode } from '@dubbddb/contracts';

import { ApiProblem } from '../api/client.ts';
import { m } from '../paraglide/messages.js';

/**
The message for each problem code the API sends. Codes that only a bug in the
web app could cause share the message for an unexpected error.
*/
const problemMessages = {
  internal_error: m.problemUnexpected,
  invalid_request: m.problemUnexpected,
  method_not_allowed: m.problemUnexpected,
  not_found: m.problemNotFound,
  rate_limited: m.problemRateLimited,
  unavailable: m.problemUnavailable,
} as const satisfies Record<ProblemCode, () => string>;

/**
What to tell the reader about `error`: the message for its problem code when
the API sent one, and the message for an unexpected error otherwise.
*/
export function problemMessage(error: unknown): string {
  return error instanceof ApiProblem
    ? problemMessages[error.problem.code]()
    : m.problemUnexpected();
}
