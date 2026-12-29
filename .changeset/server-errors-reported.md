---
'@dubbddb/web': patch
---

When the web server can't render a page at all, its reader gets a
short page that says something went wrong. They used to get raw JSON,
and the error never reached the web app's maintainers.
