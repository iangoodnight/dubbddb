---
'@dubbddb/api': patch
---

The API serves accounts, by invitation during the beta: signing in
with a code sent by email, or through GitHub or Discord; the signed-in
account, with its public name, its agreement to license its edits
under CC0 1.0, and its sessions; and, for moderators and admins,
invitations, roles, and suspensions. Every route declares who may use
it. A `PATCH` that names a member the resource doesn't have, or clears
one that can't be cleared, gets `422 invalid_patch`. The graph worker
deletes expired sessions, codes, and invitations every minute.
