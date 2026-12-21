# 0023. A removal or correction that a person asks for clears the history too

- Status: accepted
- Date: 2026-12-21

## Context

The privacy policy tells anyone in the catalog that they can ask for
an entry about them to be corrected or removed, by writing to
`privacy@dubbddb.com`
([#47](https://github.com/iangoodnight/dubbddb/issues/47)).
[ADR 0017](0017-edits-review-and-history.md) keeps every change as an
edit, and gives each entry that an applied edit changed a revision
holding its whole representation before and after. An entry's history
lists its revisions publicly, and a revert of a removal re-creates the
removed entries with their old ids. So an entry removed because the
person asked would stay readable in its history, and a revert could
bring it back. A correction the person asks for, such as removing a
former name, would leave the old value public in the history too.

The requests reach a mailbox that only the maintainer reads. They come
from people who aren't curators, and who may say no more than which
entry it is and what's wrong.
[#49](https://github.com/iangoodnight/dubbddb/issues/49) writes the
first revisions and
[#51](https://github.com/iangoodnight/dubbddb/issues/51) shows them,
so the rule costs least to settle before either.

## Decision

### A removal a person asks for

- **An admin marks a removal as made at the person's request.** It is
  a removal as ADR 0017 describes, taking the entry's credits and
  aliases with it, and it applies at once, as every admin's edit does.
  Its note says only that the person asked, never who wrote or what
  they said.
- **It clears what the history holds about what it removes.** Each
  revision of the removed entries keeps its edit, its entry's kind and
  id, what happened to the entry, and the version it reached, but
  loses the representations before and after. Each edit that changed
  those entries keeps its author, dates, citations, note, and review,
  but loses its changes to them. The history then shows that edits
  were made, by whom, and when, and marks what was cleared, without
  saying what it held.
- **It can't be reverted.** Nothing is left to restore. The entry's id
  keeps answering `410 Gone`, and its history shows the removal.
- **The admin can also clear the note of an earlier edit** when the
  note names the person.

### A correction a person asks for

- **An admin answering a request can mark a correction the same way.**
  It changes the entry as any edit does, such as removing a former
  name from a person's other names, and it also clears the values it
  corrects from the entry's earlier revisions, and from the edits that
  set them: field by field, and item by item in a list. The rest of
  each revision stays.

### Who makes them

- **Admins only.** The requests reach `privacy@dubbddb.com`, which the
  maintainer reads, and these are the only edits that change what the
  history says.

## Considered alternatives

- **Hiding the revisions from everyone but admins,** as Wikipedia's
  revision deletion does. The history would stay whole for those who
  check it, but dubbddb would still keep what the person asked it to
  remove.
- **Deleting the removed entry's revisions outright.** Nothing would
  be left, but edits that also changed other entries would lose part
  of their record, and the history could no longer show who added the
  entry, or when.
- **Removals only.** Corrections would stay ordinary edits, and a
  corrected value, such as a former name, would stay public in the
  history for good.
- **Moderators too.** More people could answer requests, but each one
  would have to be forwarded to them, and more accounts could change
  what the history says.

## Consequences

- An entry's history can hold gaps that say they're gaps: a revision,
  or an edit's change, marked as cleared at the person's request.
- A revert of an earlier edit that changed a removed entry is refused,
  as ADR 0017 already refuses a revert once an entry has changed
  since.
- Nothing in the catalog records who asked, or what was removed, so an
  edit could add the person again later. The curators' guide
  ([#57](https://github.com/iangoodnight/dubbddb/issues/57)) says not
  to, and an admin who sees such an edit reverts it.
- Backups and the maintainer's dumps keep the old state until they're
  deleted, within 30 days, as the privacy policy says. Copies made
  from the public catalog before the removal are beyond dubbddb's
  reach.
- The edits of
  [#49](https://github.com/iangoodnight/dubbddb/issues/49) can be
  marked as made at a person's request, and their revisions and
  changes cleared, and the history of
  [#51](https://github.com/iangoodnight/dubbddb/issues/51) shows what
  was cleared as cleared.
- ADR 0017 still holds for every other edit.

## Links

- [#95](https://github.com/iangoodnight/dubbddb/issues/95): the issue
  this ADR was written under
- [ADR 0017](0017-edits-review-and-history.md): edits, review, and
  history, which this ADR partly supersedes
- [ADR 0016](0016-accounts-and-sign-in.md): the roles, and what an
  admin may do
- [The privacy policy](https://dubbddb.com/privacy): what a person in
  the catalog can ask for
