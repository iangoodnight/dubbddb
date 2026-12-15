---
'@dubbddb/web': patch
---

The web app reports its unexpected errors to its maintainers through
Sentry, from the server and from the browser, with nothing that
identifies the reader. The browser fetches Sentry's code after the
page has loaded, so pages load as quickly as before, and every route
now shows the same error page.
