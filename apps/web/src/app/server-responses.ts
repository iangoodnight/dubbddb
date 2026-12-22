import { HttpStatus } from '@dubbddb/contracts';

const www = 'www.';

/**
 * A `308` from a `www.` host to the same path on the bare domain, where the web
 * app answers (ADR 0019), or `undefined` for any other host. Fly's proxy ends
 * TLS and passes requests on over HTTP, and sends HTTP to HTTPS itself, so the
 * new address is always HTTPS.
 */
export function bareDomainRedirect(request: Request): Response | undefined {
  const url = new URL(request.url);
  if (!url.hostname.startsWith(www)) {
    return undefined;
  }
  url.hostname = url.hostname.slice(www.length);
  url.protocol = 'https:';
  url.port = '';
  return Response.redirect(url, HttpStatus.PERMANENT_REDIRECT);
}

/**
 * `response` with `X-Robots-Tag: noindex`, which asks search engines to leave
 * the page out of their results (ADR 0019).
 */
export function withNoindex(response: Response): Response {
  const marked = new Response(response.body, response);
  marked.headers.set('x-robots-tag', 'noindex');
  return marked;
}
