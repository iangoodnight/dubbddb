import type { z } from 'zod';

import { type Problem, problemSchema } from '@dubbddb/contracts';

import { parseEnvironment } from '../config/environment.ts';

/**
An error response from the API, with its problem details. Components show the
message for its `code`, never its English `title` or `detail` (ADR 0006).
*/
export class ApiProblem extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.detail);
    this.name = 'ApiProblem';
    this.problem = problem;
  }
}

const { apiUrl } = parseEnvironment(import.meta.env);

/**
Reads `path` from the API and parses the body with `schema`, the response's
schema from `@dubbddb/contracts` (ADR 0004). Throws an `ApiProblem` for an
error response, and a Zod error for a body that doesn't match its schema.
*/
export async function getFromApi<Output>(
  path: string,
  schema: z.ZodType<Output>,
): Promise<Output> {
  const response = await fetch(new URL(path, apiUrl), {
    headers: { accept: 'application/json, application/problem+json' },
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    throw new ApiProblem(problemSchema.parse(body));
  }
  return schema.parse(body);
}
