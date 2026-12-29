---
'@dubbddb/api': patch
---

A request body over the size limit gets `413 content_too_large`, whose
`detail` names the limit, rather than `400 invalid_request`. The limit
is 1 MiB, as it was.
