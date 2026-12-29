import {
  HttpStatus,
  personSchema,
  problemCodes,
  readerHeaders,
} from '@dubbddb/contracts';
import { getRequestHeader } from '@tanstack/react-start/server';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import {
  answerWith,
  api,
  apiUrl,
  failWith,
  failWithProblem,
  requests,
} from '../../testing/api-mock.ts';
import {
  ids,
  newerProblem,
  newerValue,
  problemFor,
  wren,
} from '../../testing/fixtures.ts';
import { ApiError, getFromApi } from '../api-client.ts';

// Outside Start, the server's request isn't there to read, so each test says
// what its header holds. Left alone, it holds nothing.
vi.mock(import('@tanstack/react-start/server'), () => ({
  getRequestHeader: vi.fn<typeof getRequestHeader>(),
}));

// As long as `openssl rand -base64 32` prints.
const forwardingSecret = 'k7Vq0mXr2b9wE4tY6uI8oP1aS3dF5gH7jK9lZ2xC4v0=';
const reader = '198.51.100.7';

async function caught(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('The promise resolved.');
}

/**
 * Renders for `reader`, as the proxy's `fly-client-ip` header says, and returns
 * the headers of the request the API receives.
 */
async function headersSentFor(
  readerAddress: string | undefined,
): Promise<Headers> {
  vi.mocked(getRequestHeader).mockImplementation((name) =>
    name === 'fly-client-ip' ? readerAddress : undefined,
  );
  const sent: Headers[] = [];
  api.use(
    http.get(`${apiUrl}/*`, ({ request }) => {
      sent.push(request.headers);
      return HttpResponse.json(wren);
    }),
  );
  await getFromApi(`/v1/people/${ids.wren}`, personSchema);
  const [headers] = sent;
  if (headers === undefined) {
    throw new Error('The API received no request.');
  }
  return headers;
}

describe('ApiError', () => {
  it.each(problemCodes)(
    'acts on the code %s, which it knows, whatever the status',
    (code) => {
      const problem = { ...problemFor(code), status: HttpStatus.NOT_FOUND };
      expect(new ApiError(problem).code).toBe(code);
    },
  );

  it.each([
    [HttpStatus.UNAUTHORIZED, 'unauthenticated'],
    [HttpStatus.FORBIDDEN, 'forbidden'],
    [HttpStatus.NOT_FOUND, 'not_found'],
    [HttpStatus.METHOD_NOT_ALLOWED, 'method_not_allowed'],
    [HttpStatus.REQUEST_TIMEOUT, 'request_timeout'],
    [HttpStatus.PRECONDITION_FAILED, 'precondition_failed'],
    [HttpStatus.CONTENT_TOO_LARGE, 'content_too_large'],
    [HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'unsupported_media_type'],
    [HttpStatus.TOO_MANY_REQUESTS, 'rate_limited'],
    [HttpStatus.REQUEST_HEADER_FIELDS_TOO_LARGE, 'headers_too_large'],
    [HttpStatus.SERVICE_UNAVAILABLE, 'unavailable'],
  ] as const)(
    "acts on the status %i of a code it doesn't know, as %s",
    (status, code) => {
      expect(new ApiError(newerProblem(status)).code).toBe(code);
    },
  );

  // The codes for 409 and 422 each name one problem, and none is for 502.
  it.each([
    [HttpStatus.BAD_REQUEST, 'invalid_request'],
    [HttpStatus.CONFLICT, 'invalid_request'],
    [HttpStatus.UNPROCESSABLE_CONTENT, 'invalid_request'],
    [HttpStatus.INTERNAL_SERVER_ERROR, 'internal_error'],
    [HttpStatus.BAD_GATEWAY, 'internal_error'],
  ] as const)(
    "acts on the class of the status %i of a code it doesn't know, as %s",
    (status, code) => {
      expect(new ApiError(newerProblem(status)).code).toBe(code);
    },
  );
});

describe('getFromApi', () => {
  it('reads a path from the API and parses the body', async () => {
    await expect(
      getFromApi(`/v1/people/${ids.wren}`, personSchema),
    ).resolves.toStrictEqual(wren);
    expect(requests).toStrictEqual([`${apiUrl}/v1/people/${ids.wren}`]);
  });

  it('accepts JSON and problem details', async () => {
    const headers = await headersSentFor(undefined);
    expect(headers.get('accept')).toBe(
      'application/json, application/problem+json',
    );
  });

  it('throws the problem from an error response', async () => {
    const problem = failWith('not_found');
    const error = await caught(
      getFromApi(`/v1/people/${ids.mika}`, personSchema),
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toHaveProperty('problem', problem);
  });

  it("throws a problem as the API sent it, for a code and a status it doesn't know", async () => {
    const problem = newerProblem(HttpStatus.BAD_GATEWAY);
    failWithProblem(problem);
    const error = await caught(
      getFromApi(`/v1/people/${ids.mika}`, personSchema),
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toHaveProperty('problem', problem);
  });

  it("reads an enum's value that it doesn't know as undefined", async () => {
    const alias = { language: 'en', name: 'Birdie' };
    answerWith({ ...wren, aliases: [{ ...alias, kind: newerValue }] });
    await expect(
      getFromApi(`/v1/people/${ids.wren}`, personSchema),
    ).resolves.toStrictEqual({
      ...wren,
      aliases: [{ ...alias, kind: undefined }],
    });
  });

  it("rejects a body that doesn't match its schema", async () => {
    answerWith({ ...wren, id: 'wren' });
    await expect(
      getFromApi(`/v1/people/${ids.wren}`, personSchema),
    ).rejects.toThrow('Invalid UUID');
  });

  it('passes along the reader a page renders for, with the secret', async () => {
    vi.stubEnv('CLIENT_ADDRESS_HEADER', 'fly-client-ip');
    vi.stubEnv('READER_FORWARDING_SECRET', forwardingSecret);
    const headers = await headersSentFor(reader);
    expect(headers.get(readerHeaders.address)).toBe(reader);
    expect(headers.get(readerHeaders.secret)).toBe(forwardingSecret);
  });

  it('passes nothing along without the secret', async () => {
    vi.stubEnv('CLIENT_ADDRESS_HEADER', 'fly-client-ip');
    const headers = await headersSentFor(reader);
    expect(headers.has(readerHeaders.address)).toBe(false);
    expect(headers.has(readerHeaders.secret)).toBe(false);
  });

  it("passes nothing along without the reader's address", async () => {
    vi.stubEnv('CLIENT_ADDRESS_HEADER', 'fly-client-ip');
    vi.stubEnv('READER_FORWARDING_SECRET', forwardingSecret);
    const headers = await headersSentFor(undefined);
    expect(headers.has(readerHeaders.address)).toBe(false);
    expect(headers.has(readerHeaders.secret)).toBe(false);
  });

  it("passes nothing along without the proxy's header", async () => {
    vi.stubEnv('READER_FORWARDING_SECRET', forwardingSecret);
    const headers = await headersSentFor(reader);
    expect(headers.has(readerHeaders.address)).toBe(false);
    expect(getRequestHeader).not.toHaveBeenCalled();
  });
});
