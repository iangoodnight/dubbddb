---
'@dubbddb/api': patch
---

Suspending an account, changing its role, and revoking an invitation
go by how the account or the invitation is when the change is made. A
change that came just before could be missed: an account that had just
been made a moderator could still be suspended by another moderator,
and an invitation that had just been used could still be revoked. Of
two requests that suspend an account at once, only the first gets
`201`.
