import { HttpStatus } from '@dubbddb/contracts';
import { describe, expect, it } from 'vitest';

import { bareDomainRedirect, withNoindex } from '../server-responses.ts';

describe('bareDomainRedirect', () => {
  it('sends www to the same path on the bare domain, over HTTPS', () => {
    const response = bareDomainRedirect(
      new Request('https://www.dubbddb.com/people/wren?view=graph'),
    );
    expect(response?.status).toBe(HttpStatus.PERMANENT_REDIRECT);
    expect(response?.headers.get('location')).toBe(
      'https://dubbddb.com/people/wren?view=graph',
    );
  });

  it('leaves every other host alone', () => {
    expect(
      bareDomainRedirect(new Request('https://dubbddb.com/')),
    ).toBeUndefined();
    expect(
      bareDomainRedirect(new Request('https://staging.dubbddb.com/')),
    ).toBeUndefined();
    expect(
      bareDomainRedirect(new Request('http://localhost:5173/')),
    ).toBeUndefined();
  });
});

describe('withNoindex', () => {
  it('asks search engines not to index the response, and keeps the rest', async () => {
    const created = 201;
    const response = withNoindex(
      new Response('<p>A page</p>', {
        headers: { 'content-type': 'text/html' },
        status: created,
      }),
    );
    expect(response.headers.get('x-robots-tag')).toBe('noindex');
    expect(response.headers.get('content-type')).toBe('text/html');
    expect(response.status).toBe(created);
    await expect(response.text()).resolves.toBe('<p>A page</p>');
  });
});
