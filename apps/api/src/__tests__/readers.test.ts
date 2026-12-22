import { HttpStatus, readerHeaders } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { afterAll, describe, expect, inject, it } from 'vitest';

import type { App } from '../app.ts';
import { buildApp } from '../app.ts';
import type { ReaderOptions } from '../readers.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));

afterAll(async () => {
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * One request per reader in each window, so a reader's second request is the
 * first one refused.
 */
const oneEach = { max: 1, timeWindow: 60_000 };

const forwardingSecret = 'k7Vq0mXr2b9wE4tY6uI8oP1aS3dF5gH7jK9lZ2xC4v0=';
const flyClientIp = 'fly-client-ip';

// Addresses from the ranges set aside for documentation (RFC 5737, RFC 3849).
const webServer = '203.0.113.10';
const firstReader = '198.51.100.7';
const secondReader = '2001:db8::7';

/**
 * Builds the app with a rate-limited route, runs `body`, and closes the app.
 */
async function withApp(
  readers: ReaderOptions,
  body: (
    send: (headers: Record<string, string>) => Promise<number>,
  ) => Promise<void>,
): Promise<void> {
  const app: App = await buildApp({
    corsOrigins: [],
    database,
    graph,
    rateLimit: oneEach,
    readers,
    version: '0.0.0',
  });
  app.get(
    '/v1/counted',
    { config: { access: 'public', cacheControl: 'no-store' } },
    () => ({}),
  );
  try {
    await body(async (headers) => {
      const response = await app.inject({
        headers,
        method: 'GET',
        url: '/v1/counted',
      });
      return response.statusCode;
    });
  } finally {
    await app.close();
  }
}

describe('the rate limit', () => {
  it("counts readers apart by the proxy's header", async () => {
    await withApp({ clientAddressHeader: flyClientIp }, async (send) => {
      expect(await send({ [flyClientIp]: firstReader })).toBe(HttpStatus.OK);
      expect(await send({ [flyClientIp]: secondReader })).toBe(HttpStatus.OK);
      expect(await send({ [flyClientIp]: firstReader })).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
    });
  });

  it('counts the reader that the web server passes along with the secret', async () => {
    await withApp(
      { clientAddressHeader: flyClientIp, forwardingSecret },
      async (send) => {
        const forReader = (reader: string): Record<string, string> => ({
          [flyClientIp]: webServer,
          [readerHeaders.address]: reader,
          [readerHeaders.secret]: forwardingSecret,
        });
        expect(await send(forReader(firstReader))).toBe(HttpStatus.OK);
        expect(await send(forReader(secondReader))).toBe(HttpStatus.OK);
        // The same reader, calling the API from the browser.
        expect(await send({ [flyClientIp]: firstReader })).toBe(
          HttpStatus.TOO_MANY_REQUESTS,
        );
        // The web server's own address hasn't been counted yet.
        expect(await send({ [flyClientIp]: webServer })).toBe(HttpStatus.OK);
      },
    );
  });

  it('ignores an address passed along without the secret', async () => {
    await withApp(
      { clientAddressHeader: flyClientIp, forwardingSecret },
      async (send) => {
        const passedAlong = (secret: string): Record<string, string> => ({
          [flyClientIp]: webServer,
          [readerHeaders.address]: firstReader,
          [readerHeaders.secret]: secret,
        });
        const nearlyTheSecret = forwardingSecret.slice(1);
        expect(await send(passedAlong('not-the-secret'))).toBe(HttpStatus.OK);
        // Counted as the web server, which has used its one request.
        expect(await send(passedAlong(nearlyTheSecret))).toBe(
          HttpStatus.TOO_MANY_REQUESTS,
        );
        expect(await send({ [flyClientIp]: firstReader })).toBe(HttpStatus.OK);
      },
    );
  });

  it('ignores an address passed along when the API has no secret', async () => {
    await withApp({ clientAddressHeader: flyClientIp }, async (send) => {
      const headers = {
        [flyClientIp]: webServer,
        [readerHeaders.address]: firstReader,
        [readerHeaders.secret]: forwardingSecret,
      };
      expect(await send(headers)).toBe(HttpStatus.OK);
      expect(await send(headers)).toBe(HttpStatus.TOO_MANY_REQUESTS);
    });
  });

  it("ignores a header that doesn't hold an address", async () => {
    await withApp({ clientAddressHeader: flyClientIp }, async (send) => {
      expect(await send({ [flyClientIp]: 'unknown' })).toBe(HttpStatus.OK);
      // Both fall back to the address the request came from.
      expect(await send({ [flyClientIp]: 'unknown, too' })).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
    });
  });

  it('counts the connection without a header setting', async () => {
    await withApp({}, async (send) => {
      expect(await send({ [flyClientIp]: firstReader })).toBe(HttpStatus.OK);
      expect(await send({ [flyClientIp]: secondReader })).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
    });
  });
});
