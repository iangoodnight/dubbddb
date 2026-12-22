import { personSchema, readerHeaders } from '@dubbddb/contracts';
import { getRequestHeader } from '@tanstack/react-start/server';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { api, apiUrl } from '../../testing/api-mock.ts';
import { ids, wren } from '../../testing/fixtures.ts';
import { getFromApi } from '../api-client.ts';

// Start's compiler builds an isomorphic function for the browser from its
// client implementation alone. Without the compiler, the function runs the
// server's, so this file stands in for the browser's build.
// eslint-disable-next-line vitest/prefer-import-in-mock -- The stand-in builds only the chain getFromApi calls, server() then client(), where the typed form asks for the whole of createIsomorphicFn's type.
vi.mock('@tanstack/react-start', () => ({
  createIsomorphicFn: () => ({
    server: () => ({
      client: <Implementation>(client: Implementation) => client,
    }),
  }),
}));

vi.mock(import('@tanstack/react-start/server'), () => ({
  getRequestHeader: vi.fn<typeof getRequestHeader>(),
}));

// As long as `openssl rand -base64 32` prints.
const forwardingSecret = 'k7Vq0mXr2b9wE4tY6uI8oP1aS3dF5gH7jK9lZ2xC4v0=';

describe('getFromApi in the browser', () => {
  it('never passes a reader along, even where the server would', async () => {
    vi.stubEnv('CLIENT_ADDRESS_HEADER', 'fly-client-ip');
    vi.stubEnv('READER_FORWARDING_SECRET', forwardingSecret);
    vi.mocked(getRequestHeader).mockReturnValue('198.51.100.7');
    const sent: Headers[] = [];
    api.use(
      http.get(`${apiUrl}/*`, ({ request }) => {
        sent.push(request.headers);
        return HttpResponse.json(wren);
      }),
    );
    await getFromApi(`/v1/people/${ids.wren}`, personSchema);
    expect(
      sent.map((headers) => headers.has(readerHeaders.address)),
    ).toStrictEqual([false]);
    expect(
      sent.map((headers) => headers.has(readerHeaders.secret)),
    ).toStrictEqual([false]);
    expect(getRequestHeader).not.toHaveBeenCalled();
  });
});
