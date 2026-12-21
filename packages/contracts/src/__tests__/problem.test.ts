import { describe, expect, it } from 'vitest';

import { HttpStatus } from '../http-status.ts';
import type { Problem } from '../problem.ts';
import { problemCodes, problemSchema, problemTypes } from '../problem.ts';

const notFound: Problem = {
  code: 'not_found',
  detail: 'Nothing is at /v1/nowhere.',
  status: HttpStatus.NOT_FOUND,
  title: 'Not found',
  type: 'about:blank',
};

describe('problemSchema', () => {
  it.each(problemCodes)('accepts a %s problem built from its type', (code) => {
    const problem = {
      ...problemTypes[code],
      code,
      detail: 'What went wrong, for a developer.',
      type: 'about:blank',
    };
    expect(problemSchema.parse(problem)).toStrictEqual(problem);
  });

  it('rejects a code the API never sends', () => {
    expect(problemSchema.safeParse({ ...notFound, code: 'gone' }).success).toBe(
      false,
    );
  });

  it('rejects a status that no problem type has', () => {
    expect(
      problemSchema.safeParse({ ...notFound, status: HttpStatus.OK }).success,
    ).toBe(false);
  });

  it('requires a detail', () => {
    expect(
      problemSchema.safeParse({ ...notFound, detail: undefined }).success,
    ).toBe(false);
  });
});
