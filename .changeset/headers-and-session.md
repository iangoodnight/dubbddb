---
'@dubbddb/api': patch
---

The OpenAPI document says more of what a client needs. A `PATCH` takes
`application/merge-patch+json`, which the document listed as
`application/json`. Each operation says whether it needs the session
cookie, which the document declares as its security scheme. Responses
name the headers to act on: `ETag`, `Location`, `WWW-Authenticate`,
`Accept-Patch`, and `Retry-After`. The errors that carry them, `401`,
`415`, `429`, and `503`, have entries of their own.
