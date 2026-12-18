# @dubbddb/web

## 0.1.1

### Patch Changes

- 49e10a3: A privacy policy at `/privacy` says what dubbddb keeps
  about its readers, its curators, and the people in its catalog, who
  else receives it, for how long, and where to write with a question
  or a request.
- c59fde3: Every page's footer links to the privacy policy.
- 90c90c1: The privacy policy names Proton, which receives the email
  people send to dubbddb, and says how long that email is kept.
- 95deae9: Pages no longer set a cookie. Each is still shown in the
  browser's preferred language.
- 1939923: The web app reports its unexpected errors to its
  maintainers through Sentry, from the server and from the browser,
  with nothing that identifies the reader. The browser fetches
  Sentry's code after the page has loaded, so pages load as quickly as
  before, and every route now shows the same error page.
- 81eaecd: Pages don't tell Sentry when they load: a reader's browser
  contacts Sentry only to report an error, and the web server counts
  no sessions there.
- e06763f: A page rendered on the server counts against its own
  reader's share of the API's rate limit, not one share for every
  reader.
- 81c3b3c: While the `NOINDEX` setting is on, every API response and
  every page asks search engines not to index it, so a site that isn't
  open yet stays out of search results.
- 01bd6be: A page asked for at `www.` moves to the same page without
  it.
- f3859b3: A person's page carries less script before its graph: the
  library that holds the graph's nodes now loads with the graph, once
  the page has loaded, rather than with the page itself.

## 0.1.0

### Minor Changes

- The first release, the walking skeleton. A person's page shows their
  other names and their roles: tables of their credits by work,
  version, and part, and a graph of the same credits that links voice
  actors, characters, versions, and works. A name in the tables opens
  that person's page. Pages render on the server, so their text
  arrives first, and the graph draws once the page has loaded.
