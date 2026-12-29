---
'@dubbddb/api': patch
---

Errors from before the API looks for a route are problem details like
the rest, and are never cached. A path that doesn't decode, or a
request that isn't HTTP, gets `400 invalid_request`. A URL and headers
that reach 16 KiB get `431 headers_too_large`, and headers that take
over a minute to arrive get `408 request_timeout`. An id of more than
100 characters gets `400 invalid_request`, as any other that isn't a
UUID does, rather than `414`. A request that comes while the API shuts
down gets its usual answer rather than a `503`.
