---
'@dubbddb/api': patch
---

While the API sheds load, it answers with the status `503`, as the
OpenAPI document says. The problem details and `Retry-After` were
right before, but the status was `500`.
