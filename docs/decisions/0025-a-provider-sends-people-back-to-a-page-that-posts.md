# 0025. A provider sends people back to a page that posts to the API

- Status: accepted
- Date: 2026-12-22

## Context

Signing in with GitHub or Discord
([ADR 0016](0016-accounts-and-sign-in.md)) ends when the provider
sends the browser back with a one-time code, and the state that the
sign-in began with. OAuth 2.0 delivers them in a redirect, so the
browser's request is a GET, and neither provider can send them by
POST. Better Auth finishes the sign-in on that GET: it exchanges the
code, makes the account on a first sign-in, and starts a session.

The API follows RFC 9110 ([ADR 0005](0005-http-api-conventions.md)),
which counts GET as safe, and says that when a resource's purpose is
an unsafe action, its owner "MUST disable or disallow that action when
it is accessed using a safe request method" (section 9.2.1). Starting
a session, and making an account, are unsafe actions.

## Decision

- **The provider sends people back to a page of the web app,**
  `/sign-in/callback/github` or `/sign-in/callback/discord`, which
  changes nothing. It posts what the provider sent, as a form, to the
  API's `POST /auth/callback/github` or `/auth/callback/discord`.
- **The API signs in on that POST.** It hands the code and the state
  to Better Auth, which finishes as its own callback does, and answers
  `303 See Other` with the page that shows how it went, which the
  browser loads with a GET. The API has no GET callback.
- **Each OAuth app's callback URL is that page,** on the web app's
  host, in development, staging, and production.

## Considered alternatives

- **Better Auth's own GET callback.** The usual way, and one page
  fewer. The one-time code, and a state that has to match a cookie its
  browser was given, keep a crawler or another site from signing
  anyone in. But the GET would still make accounts and sessions, which
  RFC 9110 rules out.
- **A GET callback on the API that answers with a page that posts back
  to it.** The OAuth apps would stay on the API's host, but the API
  would serve HTML and a script past its content security policy, and
  its check of a write's origin would have to admit its own.

## Consequences

- The web app has a page per provider that posts at once. The page is
  never stored, and sends no `Referer`, since its address holds the
  code. Its content security policy lets a form post to the API.
- Signing in with a provider takes one more step, a page that the
  browser leaves at once.
- These two routes take a form, `application/x-www-form-urlencoded`,
  which a page posts without a script. Every other write takes JSON.
- The OAuth apps call back to the web app's host, as the recipes say.

## Links

- [#48](https://github.com/iangoodnight/dubbddb/issues/48): the issue
  this ADR was written under
- [ADR 0016](0016-accounts-and-sign-in.md): accounts and sign-in
- [ADR 0005](0005-http-api-conventions.md): the API follows the HTTP
  RFCs
- [RFC 9110, section 9.2.1](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.1):
  safe methods
- [RFC 9110, section 15.4.4](https://www.rfc-editor.org/rfc/rfc9110#section-15.4.4):
  303 See Other
