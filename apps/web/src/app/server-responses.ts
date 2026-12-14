/**
`response` with `X-Robots-Tag: noindex`, which asks search engines to leave the
page out of their results (ADR 0019).
*/
export function withNoindex(response: Response): Response {
  const marked = new Response(response.body, response);
  marked.headers.set('x-robots-tag', 'noindex');
  return marked;
}
