---
'@dubbddb/api': patch
---

Every write under `/v1` honors `If-Match` and `If-None-Match`, which
the API used to ignore. A write whose condition is false gets
`412 precondition_failed` and changes nothing, so a client that sends
back the `ETag` it read can't undo a change that it hasn't seen. A
header that is neither `*` nor a list of entity tags gets
`400 invalid_request`. The OpenAPI document lists both headers, and
the `412`, for each write.
