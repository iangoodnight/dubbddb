import { describe, expect, it } from 'vitest';

import {
  HttpStatus,
  isClientError,
  isInformational,
  isRedirection,
  isServerError,
  isSuccessful,
} from '../src/http-status.ts';

const classes = [
  ['informational', isInformational],
  ['successful', isSuccessful],
  ['redirection', isRedirection],
  ['client error', isClientError],
  ['server error', isServerError],
] as const;

describe('HttpStatus', () => {
  it('names each code once', () => {
    const codes = Object.values(HttpStatus);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it.each(Object.entries(HttpStatus))(
    'puts %s in exactly one class',
    (_name, code) => {
      expect(classes.filter(([, isIn]) => isIn(code))).toHaveLength(1);
    },
  );
});

describe('the class predicates', () => {
  it.each([
    [HttpStatus.CONTINUE, 'informational'],
    [HttpStatus.OK, 'successful'],
    [HttpStatus.NO_CONTENT, 'successful'],
    [HttpStatus.NOT_MODIFIED, 'redirection'],
    [HttpStatus.BAD_REQUEST, 'client error'],
    [HttpStatus.TOO_MANY_REQUESTS, 'client error'],
    [HttpStatus.INTERNAL_SERVER_ERROR, 'server error'],
    [HttpStatus.NETWORK_AUTHENTICATION_REQUIRED, 'server error'],
  ] as const)('class %i as %s', (code, expected) => {
    expect(
      classes.filter(([, isIn]) => isIn(code)).map(([name]) => name),
    ).toStrictEqual([expected]);
  });
});
