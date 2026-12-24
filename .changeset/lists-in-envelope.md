---
'@dubbddb/api': patch
---

The API's lists answer an object, with the records under `data`, and
their count and the links to the pages beside them under `metadata`.
The accounts and the invitations are paged by `limit` and `offset`, 20
at a time unless asked, and at most 100. `GET /v1/invitations/{id}`
reads an invitation, and ending a session moves from
`DELETE /v1/account/sessions/{id}` to `DELETE /v1/sessions/{id}`.
