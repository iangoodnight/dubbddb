---
'@dubbddb/web': patch
---

A page rendered on the server counts against its own reader's share of
the API's rate limit, not one share for every reader.
