---
'@dubbddb/web': patch
---

Pages no longer tell Sentry each time they load: a reader's browser
contacts Sentry only to report an error, and the web server no longer
counts its requests there as sessions.
