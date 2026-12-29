import { z } from 'zod';

import { HttpStatus } from './http-status.ts';
import type { ReadonlyDeep } from './readonly.ts';

/**
 * The error codes the API sends. A code names one kind of problem and keeps its
 * meaning, so the web app can show a message for each (ADR 0006).
 */
export const problemCodes = [
  'content_too_large',
  'forbidden',
  'headers_too_large',
  'internal_error',
  'invalid_body',
  'invalid_patch',
  'invalid_request',
  'method_not_allowed',
  'not_found',
  'precondition_failed',
  'public_name_taken',
  'rate_limited',
  'request_timeout',
  'unauthenticated',
  'unavailable',
  'unsupported_media_type',
  'unusable_invitation',
] as const;

/** One of the error codes the API sends, such as `not_found`. */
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
  content_too_large: {
    status: HttpStatus.CONTENT_TOO_LARGE,
    title: 'Content too large',
  },
  forbidden: { status: HttpStatus.FORBIDDEN, title: 'Forbidden' },
  headers_too_large: {
    status: HttpStatus.REQUEST_HEADER_FIELDS_TOO_LARGE,
    title: 'Headers too large',
  },
  internal_error: {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    title: 'Internal server error',
  },
  invalid_body: {
    status: HttpStatus.UNPROCESSABLE_CONTENT,
    title: 'Invalid body',
  },
  invalid_patch: {
    status: HttpStatus.UNPROCESSABLE_CONTENT,
    title: 'Invalid patch',
  },
  invalid_request: { status: HttpStatus.BAD_REQUEST, title: 'Invalid request' },
  method_not_allowed: {
    status: HttpStatus.METHOD_NOT_ALLOWED,
    title: 'Method not allowed',
  },
  not_found: { status: HttpStatus.NOT_FOUND, title: 'Not found' },
  precondition_failed: {
    status: HttpStatus.PRECONDITION_FAILED,
    title: 'Precondition failed',
  },
  public_name_taken: {
    status: HttpStatus.CONFLICT,
    title: 'Public name taken',
  },
  rate_limited: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    title: 'Too many requests',
  },
  request_timeout: {
    status: HttpStatus.REQUEST_TIMEOUT,
    title: 'Request timeout',
  },
  unauthenticated: {
    status: HttpStatus.UNAUTHORIZED,
    title: 'Unauthenticated',
  },
  unavailable: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    title: 'Service unavailable',
  },
  unsupported_media_type: {
    status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    title: 'Unsupported media type',
  },
  unusable_invitation: {
    status: HttpStatus.UNPROCESSABLE_CONTENT,
    title: 'Unusable invitation',
  },
} as const satisfies Record<ProblemCode, ProblemType>;

/**
 * The statuses problems are sent with, each once, though problem types may
 * share one, in ascending order.
 */
const problemStatuses = [
  ...new Set(Object.values(problemTypes).map(({ status }) => status)),
].toSorted((left, right) => left - right);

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

/** Problem details (RFC 9457), which every error from the API carries. */
export type Problem = ReadonlyDeep<z.infer<typeof problemSchema>>;
