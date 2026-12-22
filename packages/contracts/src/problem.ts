import { z } from 'zod';

import { HttpStatus } from './http-status.ts';

/**
 * The error codes the API sends. A code names one kind of problem and keeps its
 * meaning, so the web app can show a message for each (ADR 0006).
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
 * A kind of problem as HTTP carries it: its status code, and its title, which
 * RFC 9457 keeps the same for every occurrence.
 */
interface ProblemType {
  readonly status: HttpStatus;
  readonly title: string;
}

/** The problem type behind each code. */
export const problemTypes = {
  internal_error: {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    title: 'Internal server error',
  },
  invalid_request: { status: HttpStatus.BAD_REQUEST, title: 'Invalid request' },
  method_not_allowed: {
    status: HttpStatus.METHOD_NOT_ALLOWED,
    title: 'Method not allowed',
  },
  not_found: { status: HttpStatus.NOT_FOUND, title: 'Not found' },
  rate_limited: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    title: 'Too many requests',
  },
  unavailable: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    title: 'Service unavailable',
  },
} as const satisfies Record<ProblemCode, ProblemType>;

/**
 * The statuses problems are sent with, one for each problem type, in ascending
 * order.
 */
const problemStatuses = Object.values(problemTypes)
  .map(({ status }) => status)
  .toSorted((left, right) => left - right);

/** The problem type that the schema's examples show. */
const exampleType = problemTypes.not_found;

/**
 * An error response: RFC 9457 problem details, sent as
 * `application/problem+json`, with the stable `code` member from ADR 0005.
 * `status` is the status of one of the problem types. `title` and `detail` are
 * for developers; the web app shows its own message for the code instead. The
 * examples in the OpenAPI document describe one `not_found` problem.
 */
export const problemSchema = z
  .object({
    code: problemCodeSchema.meta({
      description: 'The stable code that clients act on.',
      examples: ['not_found'],
    }),
    detail: z.string().meta({
      description: 'What went wrong this time, for a developer.',
      examples: ['No route matches GET /v1/nowhere.'],
    }),
    instance: z
      .string()
      .optional()
      .meta({
        description:
          '`urn:uuid:` and the id of the request, which the logs carry as well.',
        examples: ['urn:uuid:5f1d3c2a-8b4e-4f6a-9c7d-2e1b0a9f8e7d'],
      }),
    status: z.literal(problemStatuses).meta({
      description: 'The HTTP status code.',
      examples: [exampleType.status],
    }),
    title: z.string().meta({
      description: 'A summary of the problem type, the same every time.',
      examples: [exampleType.title],
    }),
    type: z.string().meta({
      description:
        'The URI of the problem type, a path such as `/problems/not-found`.',
      examples: ['/problems/not-found'],
    }),
  })
  .meta({
    description:
      'Problem details (RFC 9457), which every error carries. Clients act on `code`. `title` and `detail` are in English, for developers.',
    id: 'Problem',
  });

export type Problem = z.infer<typeof problemSchema>;
