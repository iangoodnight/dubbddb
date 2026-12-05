import { describe, expect, it } from 'vitest';

import {
  type Problem,
  problemCodes,
  problemSchema,
  problemTypes,
} from '../src/problem.ts';

const notFound: Problem = {
  code: 'not_found',
  detail: 'Nothing is at /v1/nowhere.',
  status: 404,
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

  it('rejects a status that is not an error', () => {
    expect(problemSchema.safeParse({ ...notFound, status: 200 }).success).toBe(
      false,
    );
  });

  it('requires a detail', () => {
    expect(
      problemSchema.safeParse({ ...notFound, detail: undefined }).success,
    ).toBe(false);
  });
});
