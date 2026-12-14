import { describe, expect, it } from 'vitest';

import { withNoindex } from '../server-responses.ts';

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
