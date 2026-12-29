---
'@dubbddb/api': patch
---

A write that brings a session needs that session's CSRF token, in
`X-CSRF-Token`, and gets `403 forbidden` without it.
`GET /auth/get-session` sends the token in a response header of the
same name, which only the web app's pages can read, and it stays the
same for as long as the session lasts. The API still checks where each
write comes from, so a forged one has to get past both checks. The
OpenAPI document lists the token as a second security scheme.
