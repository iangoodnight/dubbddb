import { z } from 'zod';

/**
The error codes the API sends. A code names one kind of problem and keeps its
meaning, so the web app can show a message for each (ADR 0006).
*/
export const problemCodes = [
  'internal_error',
  'invalid_request',
  'method_not_allowed',
  'not_found',
  'rate_limited',
  'unavailable',
] as const;

export type ProblemCode = (typeof problemCodes)[number];

export const problemCodeSchema = z.enum(problemCodes);

/**
A kind of problem as HTTP carries it: its status code, and its title, which
RFC 9457 keeps the same for every occurrence.
*/
interface ProblemType {
  readonly status: number;
  readonly title: string;
}

/**
The problem type behind each code.
*/
export const problemTypes = {
  internal_error: { status: 500, title: 'Internal server error' },
  invalid_request: { status: 400, title: 'Invalid request' },
  method_not_allowed: { status: 405, title: 'Method not allowed' },
  not_found: { status: 404, title: 'Not found' },
  rate_limited: { status: 429, title: 'Too many requests' },
  unavailable: { status: 503, title: 'Service unavailable' },
} as const satisfies Record<ProblemCode, ProblemType>;

/**
An error response: RFC 9457 problem details, sent as
`application/problem+json`, with the stable `code` member from ADR 0005.
`title` and `detail` are for developers; the web app shows its own message for
the code instead.
*/
export const problemSchema = z.object({
  code: problemCodeSchema,
  detail: z.string(),
  instance: z.string().optional(),
  status: z.int().min(400).max(599),
  title: z.string(),
  type: z.string(),
});

export type Problem = z.infer<typeof problemSchema>;
