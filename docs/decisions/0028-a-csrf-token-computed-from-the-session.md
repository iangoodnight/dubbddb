# 0028. A write that brings a session also brings a CSRF token computed from it

- Status: accepted
- Date: 2026-12-28

## Context

A page on another site can make a browser send a write to the API, and
the browser may add the session cookie to it.
[ADR 0016](0016-accounts-and-sign-in.md) refuses such a write by what
the browser says of it: its `Origin`, or its `Sec-Fetch-Site`. The
session cookie is `SameSite=Lax`, and writes take JSON alone. That ADR
turned anti-forgery tokens down, since they need an endpoint, and
plumbing through every form and request.

Two things speak for a token now
([#139](https://github.com/iangoodnight/dubbddb/issues/139)):

- **The other checks go by what the browser sends.** A write with
  neither header passes, since no current browser sends one, so a
  write from an old browser gets by, or one that something stripped
  the headers from. OWASP's cheat sheet refuses it unless a token
  vouches for it. `SameSite` doesn't help against another host under
  `dubbddb.com`, which is the same site to a browser.
- **The plumbing is small.** The web app writes nothing yet, and what
  its account pages will write
  ([#48](https://github.com/iangoodnight/dubbddb/issues/48)) goes
  through two clients: its own for `/v1`, and Better Auth's for
  `/auth`.

Three things about dubbddb bear on how it works:

- **The web app's pages can't read the API's cookies.** They're on
  another host, and the session cookie belongs to the API's alone.
- **A session is a row in Postgres,** which takes two queries to read.
  Public routes don't read it, and to the API all of Better Auth's
  routes are public: Better Auth reads the session itself.
- **A page posts a provider's callback as a form**
  ([ADR 0025](0025-a-provider-sends-people-back-to-a-page-that-posts.md)),
  and a form can't set a header.

## Decision

- **Every write that brings the session cookie needs that session's
  token,** in the request header `X-CSRF-Token`. Without it, or with
  any other, the answer is `403 forbidden`. The check of `Origin` and
  `Sec-Fetch-Site` still comes first. A write without the cookie, such
  as asking for a sign-in code, has no session to protect, and that
  check alone decides.
- **The token is computed from the session, and stored nowhere.** It's
  the HMAC-SHA-256 of the session cookie's value, under a key derived
  from `AUTH_SECRET` for these tokens alone. The cookie's value stays
  the same for as long as the session lasts, and so does the token.
  Each sign-in has its own.
- **`GET /auth/get-session` sends the token,** in a response header of
  the same name, to any request that brings the session cookie. CORS
  lets only pages from `CORS_ORIGINS` read it, and they keep it in
  memory. A session from before this decision gets its token the same
  way.
- **One check covers every route,** right after the check of `Origin`.
  It computes the token from the request's own cookie, so it reads
  nothing from the database, and it compares the two in constant time.
- **The two provider callbacks are exempt,** by `csrfToken: false` in
  their routes' config. OAuth's `state` protects them instead, as RFC
  6749 has it (section 10.12). It's random, works once, and has to
  match a signed cookie that the same browser was given within the
  last five minutes. A callback that links a provider links it to the
  account that asked, whatever session the request brings.

## Considered alternatives

- **A signed double-submit cookie:** a random part, and an HMAC over
  it and the session, which the page sends back in a header. It's
  OWASP's pattern for servers that keep no sessions, and the cookie is
  there for the page to read. Here the page can't read it, so the
  token would still have to reach it in a header, and the cookie would
  be a second copy to set, renew, and keep in step between tabs. What
  stops a forgery is the HMAC over the session, which this decision
  keeps.
- **A cookie for all of `dubbddb.com`,** which the pages could read
  without a request. So could every other host under it, and those are
  the hosts that `SameSite` lets through. Production's would go to
  staging too.
- **A random token in the session's row,** OWASP's synchronizer token.
  It proves no more than one computed from the session, and takes a
  column, and a read of the session on routes that do without one.
- **The session's id, in place of the cookie's value.** Only a live
  session would need a token. But the check would have to read the
  session first: two more queries on each of Better Auth's writes,
  which it then repeats, and a public route that reads the session.
- **A header without a token.** A form can't set one, and CORS keeps
  one from a page on another origin. OWASP counts that as enough on
  its own, and a token as a layer more, for a browser whose CORS
  fails.
- **A new token for each request, or each day.** A leaked one would
  stop working sooner. But tabs side by side would fall out of step,
  and a write from one would fail until it had read the new token.
- **Only Better Auth's five routes that change a signed-in account.**
  Signing in again while signed in would need no token. But the five
  would be a list to keep by hand, and a new route could be missing
  from it.
- **`AUTH_SECRET` itself as the key.** Better Auth signs its cookies
  with the same HMAC, so `GET /auth/get-session` would sign any value
  that a client sent as its session cookie. **A secret of its own**
  could change without ending sessions, and is one more to set in each
  environment.
- **`CSRF-Token` as the header's name.** RFC 6648 advises against `X-`
  in new names. But `X-CSRF-Token` isn't new. Rails and Laravel use
  it, so people and tools know it.

## Consequences

- A forged write has to get past two checks that rest on different
  things: what the browser says of the request, and a value that only
  the web app's pages can read.
- The web app reads `GET /auth/get-session` before its first write and
  after each sign-in, and sends the token with every write, through
  both of its clients. After a `403` it reads the token again, and
  repeats the write once if the token has changed, as it does when
  another tab has signed in. That comes with the first page that
  writes ([#48](https://github.com/iangoodnight/dubbddb/issues/48)).
- Anything else that writes with a session, such as a script, reads
  and sends the token too.
- Requiring a header is a breaking change by the API's own rules. The
  web app is still its only client, so it ships within `/v1`.
- Nobody gets a new cookie, so the privacy policy stays as it is.
- A write without a token gets `403` rather than `401` when the
  session behind its cookie has ended.
- A token goes even to a browser whose cookie no longer works, which
  needs it to sign in again.
- A new `AUTH_SECRET` changes every token. It ends every session as
  well.
- A token is no help against a script inside the web app's own pages,
  which can read whatever they can.
- A route that takes a form from a page would need an exemption, and
  something else to protect it. A test holds the exemptions to the two
  callbacks.

## Links

- [#139](https://github.com/iangoodnight/dubbddb/issues/139): the
  issue this ADR was written under
- [ADR 0016](0016-accounts-and-sign-in.md): accounts and sign-in,
  whose decision against anti-forgery tokens this one supersedes
- [ADR 0005](0005-http-api-conventions.md): public routes that never
  read the session
- [ADR 0025](0025-a-provider-sends-people-back-to-a-page-that-posts.md):
  the callbacks, which a page posts as a form
- [OWASP: Cross-Site Request Forgery Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [RFC 6749, section 10.12](https://www.rfc-editor.org/rfc/rfc6749#section-10.12):
  cross-site request forgery, and `state`
- [RFC 6648](https://www.rfc-editor.org/rfc/rfc6648): the `X-` prefix
