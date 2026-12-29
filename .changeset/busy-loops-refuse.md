---
'@dubbddb/api': patch
---

The API sheds load once it has gone a full second without catching up
with its requests, so the readers it can carry still get their answers
in time. It used to take every request, and at twice the load it can
carry, waits grew past ten seconds. `GET /health` answers even while
the API sheds load, so that a busy machine can stay in service, and
its `503`, for a database that is down, now carries `Retry-After`.
