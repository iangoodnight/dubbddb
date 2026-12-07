import { personSchema } from '@dubbddb/contracts';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { ApiProblem, getFromApi } from '../../src/lib/api-client.ts';
import {
  answerWith,
  api,
  apiUrl,
  failWith,
  requests,
} from '../support/api-mock.ts';
import { ids, wren } from '../support/fixtures.ts';

async function caught(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('The promise resolved.');
}

describe('getFromApi', () => {
  it('reads a path from the API and parses the body', async () => {
    await expect(
      getFromApi(`/v1/people/${ids.wren}`, personSchema),
    ).resolves.toStrictEqual(wren);
    expect(requests).toStrictEqual([`${apiUrl}/v1/people/${ids.wren}`]);
  });

  it('accepts JSON and problem details', async () => {
    const accepted: (null | string)[] = [];
    api.use(
      http.get(`${apiUrl}/*`, ({ request }) => {
        accepted.push(request.headers.get('accept'));
        return HttpResponse.json(wren);
      }),
    );
    await getFromApi(`/v1/people/${ids.wren}`, personSchema);
    expect(accepted).toStrictEqual([
      'application/json, application/problem+json',
    ]);
  });

  it('throws the problem from an error response', async () => {
    const problem = failWith('not_found');
    const error = await caught(
      getFromApi(`/v1/people/${ids.mika}`, personSchema),
    );
    expect(error).toBeInstanceOf(ApiProblem);
    expect(error).toHaveProperty('problem', problem);
  });

  it("rejects a body that doesn't match its schema", async () => {
    answerWith({ ...wren, name: '' });
    await expect(
      getFromApi(`/v1/people/${ids.wren}`, personSchema),
    ).rejects.toThrow('Too small');
  });
});
