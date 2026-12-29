---
'@dubbddb/api': patch
---

An account that is suspended while it signs in no longer gets a
session that works. The sign-in is refused, as one after the
suspension is: with `403 BANNED_USER` for a code, and through GitHub
or Discord, back on the sign-in page with that error. Both now say
"This account is suspended." A session that a suspended account still
has counts as none, so a request with it gets `401 unauthenticated`.
