---
'@dubbddb/web': patch
---

A page that was open before an update still says what went wrong when
the API answers with a kind of problem that is newer than the page: an
entry that isn't there, too many requests at once, or a catalog that
is unavailable. It used to say only that the page couldn't load.
