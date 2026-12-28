---
'@dubbddb/api': patch
---

The API refuses what a route doesn't define, which it used to drop
without a word: a member that a request body's schema lacks, a body
sent to a route that takes none, and an unknown query parameter, such
as a misspelled `limt`. A body that fails its schema now gets
`422 invalid_body` rather than `400 invalid_request`, which stays for
a body that is missing or doesn't parse, and for a path or a query
that is wrong. A `PATCH` body that isn't an object gets
`422 invalid_patch`. A `text/plain` body, or a merge patch sent with
any method but `PATCH`, gets `415`.
