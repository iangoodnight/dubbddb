# 0017. Every change is a cited edit, reviewed unless trusted, and kept as revisions

- Status: accepted, its rules on history and reverts for removals and
  corrections that a person asks for superseded by
  [0023](0023-removals-a-person-asks-for.md)
- Date: 2026-12-13

## Context

From the curators' beta on, every change to the catalog comes from a
signed-in curator: a contributor proposes it with its citations, a
moderator reviews it, and applying it records what changed. The tables
behind this are hard to change once they hold curators' work. The
catalog, its history, and the graph also have to stay in step: an edit
that could apply halfway would leave them disagreeing. This ADR
settles how edits are proposed, reviewed, applied, and reverted.

What is already in place:

- The catalog holds people, with their aliases; works; productions;
  characters; credits; and sources
  ([ADR 0002](0002-catalog-model.md)). Every credit cites at least one
  source through `credit_source`, and a deferred check fails any
  transaction that leaves a credit without one. Each entry has a
  `version`, which a trigger raises with every update, for this ADR's
  conflict checks.
- A write to an entry that the graph carries queues a graph job in the
  same transaction ([ADR 0003](0003-graph-projection.md)).
- `PATCH` takes JSON Merge Patch, and every read carries a strong
  `ETag`, a hash of its body
  ([ADR 0005](0005-http-api-conventions.md)).
- Each account has one of four roles: contributor, trusted, moderator,
  or admin ([ADR 0016](0016-accounts-and-sign-in.md)). Trusted
  editors' edits apply at once, and moderators review and revert
  others' edits. ADR 0016 left to this ADR how review works and what
  makes an account new.
- Contributions are released under CC0 1.0, and an edit takes facts
  from its sources, never their expression, and never a substantial
  part of another database. What counts as a source was left to this
  ADR and the curators' guide
  ([ADR 0015](0015-contributed-data-under-cc0.md)).

The beta sets the scale. Before the release candidate, the catalog
must hold the English dubs of at least 50 works, with every main and
supporting role credited and cited: on the order of a thousand
credits, entered a cast at a time. At least 90% of its people must be
in the graph's largest connected component, which duplicates
undermine, since a person entered twice splits their credits. And the
review queue's median wait must stay under 72 hours.

Established community catalogs answer the same questions in different
ways. MusicBrainz holds edits for a vote, checks each field against
what the edit expected when it applies, and redirects a merged
entity's id. OpenStreetMap applies changes at once, refuses an upload
based on a stale version, and answers `410 Gone` for a deleted
element. Wikidata keeps every revision whole, undoes an edit unless a
later one conflicts, and leaves a redirect where it merges two items.

## Decision

### Edits

An edit is one account's proposal. It holds one or more changes that
belong together, such as a production, its cast, and the new people
and characters the cast needs, with the author's note and the edit's
citations. It is reviewed as one, and applies whole or not at all.
[#49](https://github.com/iangoodnight/dubbddb/issues/49) sets a limit
on the number of changes in one edit.

Each change targets one entry: a person, with their aliases; a work; a
production; a character; a credit, with its citations; or a source. A
change is one of four kinds:

- **Create:** the new entry's whole representation.
- **Update:** a JSON Merge Patch (RFC 7396) against the entry's
  representation, the format `PATCH` already takes.
- **Remove:** the entry, with whatever depends on it dealt with in the
  same edit (see "Removing and merging").
- **Merge:** the entry, into another entry of its kind.

A change records the `version` of the entry it was based on, and an
update also records the values it expected to replace. An entry's
version covers what it owns: changing a person's aliases or a credit's
citations raises the version of the person or the credit. The entries'
representations gain a `version` member.

New entries get their ids when the edit is proposed, so one change can
refer to an entry that another change in the same edit creates. A
change refers only to entries that exist or that its own edit creates,
never to one that another waiting edit would create.

Edits are a resource of their own, at `/v1/edits`, and the entries'
routes stay read-only, so the catalog's reads stay public and
cacheable. `POST /v1/edits` proposes an edit and answers `201` with
its status. The versions travel in the body, not in `If-Match`: an
edit spans several entries, a waiting edit outlives any one response,
and an `ETag` changes whenever a representation gains a member. An
edit based on a version that is already out of date is refused with
`409` and the problem code `edit_conflict`. As ADR 0015 decided, the
routes also refuse an edit from an account that hasn't agreed to the
license in force.

An edit is waiting, applied, rejected, or withdrawn. Once proposed, it
can't be changed: its author withdraws it and proposes another.

### Citations

- **An edit that adds or changes facts cites one or more sources,**
  each with where in it the facts are: an episode's end credits, a
  timestamp, a page. A source the catalog doesn't have yet is created
  by the edit that first cites it.
- **Credits take the edit's citations.** Each credit an edit creates
  or changes is backed by the edit's citations, all of them unless the
  change names which. They become the credit's `credit_source` rows,
  each with where in the source. A changed credit keeps the citations
  it had, unless the change removes them.
- **Other entries are backed through history.** A person's name or a
  work's title cites no source of its own: each revision links to the
  edit that made it, and so to the edit's citations.
- **Removals, merges, and reverts need a note** saying why. They cite
  sources only when they add facts.

A source is one of these:

- **The dub itself:** its credits, on screen or on its packaging.
- **An official announcement or release page:** the distributor's, the
  studio's, or the publisher's.
- **The performer's own statement:** their website, a verified social
  media account, or their agency's page.

Other catalogs, wikis, and fan databases, Wikipedia included, can lead
a curator to a source, but they aren't sources. A curator follows them
to what they cite, and cites that. The curators' guide
([#57](https://github.com/iangoodnight/dubbddb/issues/57)) gives
examples.

### Review

- **Contributors' edits wait for review,** and so does any edit from a
  trusted editor that removes or merges an entry, since a mistaken one
  mixes up or hides many credits at once. Trusted editors' other edits
  apply at once, and so do all of moderators' and admins' edits, so
  nobody reviews their own.
- **Moderators and admins approve or reject waiting edits,** oldest
  first. A rejection needs a note, and an approval may have one. Notes
  are plain text, and the web app shows them as text.
- **An author may withdraw** their waiting edit.
- **Approval applies the edit,** in the transaction described under
  "Applying an edit". If an entry the edit changes has a newer version
  than the one the edit recorded, approval is refused with
  `409 edit_conflict`. The queue marks such an edit as out of date and
  shows what changed since. The moderator rejects it, or its author
  proposes it again on the current state, with the editor filling the
  form from the old edit. Since each change also stores the values it
  expected, a later release could check only the fields an edit
  changes, as MusicBrainz does, without migrating any edit.
- **An account is new until it is 14 days old and has 10 approved
  edits,** the rule MusicBrainz uses for its beginners. A moderator
  can't make a new account trusted, though an admin can grant any
  role. New accounts get tighter limits from
  [#53](https://github.com/iangoodnight/dubbddb/issues/53), including
  how many of their edits may wait at once.
- **Who sees what.** Waiting edits are visible to every signed-in
  curator, marked as waiting, so two curators don't enter the same
  cast. Rejected and withdrawn edits are visible only to their author
  and moderators. Applied edits are public, in the history of each
  entry they changed, with their notes and any review. The catalog's
  public reads never show a waiting change.
- **Curators follow their edits' status in the app.** No email is
  sent.

### Applying an edit

Applying an edit is one transaction:

1. Lock every entry the edit changes, in id order, and compare each
   one's version with the version the edit recorded. A mismatch
   refuses the edit with `409 edit_conflict`.
2. Write the changes: insert the new entries, apply each patch to the
   entry's current representation, and carry out removals and merges.
3. Record a revision for each entry changed.
4. Let the triggers queue a graph job for each entry the graph carries
   (ADR 0003).
5. Mark the edit applied, with who approved it and when.

Any failure leaves nothing behind: no write, no revision, and no job.
That includes the deferred check that every credit cites a source, and
a write that breaks a unique constraint, such as a credit that another
edit added first. Both answer `409 edit_conflict`. #49's integration
test fails each step in turn and checks that nothing was written,
recorded, or queued.

### Removing and merging

- **A removal deals with what depends on the entry** in the same edit:
  a person's credits, a work's productions, a production's credits. It
  removes them or points them at another entry, and an edit that would
  leave anything pointing at a removed entry fails.
- **A merge moves everything that refers to the duplicate** onto the
  entry it joins, then removes the duplicate: a person's credits and
  aliases, a character's credits, a work's productions, a source's
  citations. A merge that would give one person two credits for the
  same character in the same production is refused until those credits
  are merged or removed.
- **Old ids keep answering.** A removed entry's id answers `410 Gone`,
  and a merged entry's id redirects with `308` to the entry it joined.

### History

Each entry that an applied edit changed gets a revision: the entry's
kind and id, the edit, what happened to the entry (created, updated,
removed, or merged), its whole representation before and after (none
before a creation, and none after a removal), and the version it
reached. An entry's history lists its revisions, newest first, each
with its edit's author, note, citations, and review.

Diffs are computed when they are shown, field by field. Lists, such as
a person's aliases or a credit's citations, show the items added and
removed.

A revert is an edit that puts every entry the reverted edit touched
back as it was. It re-creates what the edit removed, with the same
ids, removes what the edit created, and restores the rest, so a
reverted merge brings the duplicate back and its id stops redirecting.
A revert is refused while any of those entries has changed since: the
later edit is reverted first, or the entry is fixed by hand. A revert
follows the same review rules as any other edit, except that a revert
of another account's edit applies at once only when a moderator or an
admin makes it, since reverting others' edits is a moderator's right
(ADR 0016). It records which edit it reverts, and it can be reverted
in turn.

### Authors

Each account picks a public name on the step after its first sign-in,
beside the license agreement. The name is unique, can be changed on
the account page, and appears as the author of each of the account's
edits. The account's email address and its names at GitHub and Discord
stay private. Edits outlive their accounts: when an account is
deleted, its edits stay, with no author shown.

### Tables

[#49](https://github.com/iangoodnight/dubbddb/issues/49) adds three
tables:

- **`edit`:** the author, the status, and the note; the changes, each
  with its entry's version and the values it expected, indexed by the
  entries they touch; the edit it reverts, if any; and the review:
  who, the note, and when.
- **`edit_source`:** each source the edit cites, with where in it.
- **`revision`:** one row for each entry that an applied edit changed,
  as "History" describes.

Two problem codes join the API's: `edit_conflict`, with `409`, and
`gone`, with `410`.

## Considered alternatives

- **One entry per edit,** as MusicBrainz's typed edits and Wikidata's
  revisions work. Each edit is easy to review, but a cast becomes
  dozens of edits, and a credit for a new person can't be proposed
  until the edit that adds the person is approved. MusicBrainz applies
  additions at once, which review here rules out.
- **Approving an edit change by change.** Moderators could keep the
  good parts of an edit, but applying part of one can leave credits
  without the people they name.
- **Changes as the entry's whole new state.** As easy to apply as a
  patch, but the reviewer sees everything rather than what changed.
- **Changes as rows and columns.** Close to the tables, but far from
  what a curator sees, and every migration would have to rewrite the
  waiting edits.
- **JSON Patch (RFC 6902).** It can change items inside lists, but it
  addresses them by position, which shifts, and it would be a second
  patch format beside ADR 0005's.
- **Checking only the fields an edit changes.** MusicBrainz merges
  each field when it applies an edit, and Wikidata rebases an edit
  that applies cleanly, so fewer edits go out of date. But two fields
  that must agree, such as a name and the language it's written in,
  could be changed by different edits and end up disagreeing. The
  stored expected values keep this open.
- **The last write wins.** Nothing is refused, and an approval
  silently undoes whatever changed in the meantime.
- **The usual review rule for removals and merges,** so that trusted
  editors' apply at once. Faster, but a mistaken removal or merge
  mixes up or hides many credits at once, and MusicBrainz never
  applies them at once.
- **Removals only, or neither, until M2.** Duplicates would be fixed
  by moving each credit by hand, or not at all, while they split
  people's credits and hold back the beta's connected-component
  target.
- **Every credit taking all of the edit's citations, always.**
  Simpler, but a cast entered from two episodes would cite both
  episodes for every credit.
- **Citations only on each change.** Exact, but the common case, a
  cast from one episode's credits, would repeat the same citation on
  every credit.
- **Any public page as a source, Wikipedia and other databases
  included.** Easier for curators, but facts would inherit other
  databases' errors, and copying them fact by fact adds up to the
  substantial part that ADR 0015 rules out. Wikipedia's own guideline
  says its articles aren't reliable sources for anything but
  Wikipedia. Its anime project accepts Behind The Voice Actors,
  another database, for voice credits, and a character list may name
  an English voice without saying which dub. Counting a Wikipedia
  article through one of its footnotes was weighed too; it is this
  rule with an extra step for the moderator.
- **Moderators judging each source as it comes.** No rule to write,
  but uneven, and curators couldn't know in advance what counts.
- **Every edit public, waiting and rejected ones included,** as in
  MusicBrainz and Wikidata. Transparent, but unreviewed claims and
  rejected spam would be on public pages.
- **Waiting edits seen only by their author and moderators.** More
  private, but two curators could enter the same cast without knowing.
- **New by approved edits alone, or by age alone.** Either is simpler,
  but ten quick approvals would make a day-old account established,
  and age alone says nothing of an account's work. Wikipedia's
  autoconfirmed users need four days and ten edits.
- **No separate notion of new.** A contributor would stay new until a
  moderator trusted them, with nothing to guard against a hasty grant.
- **Revisions holding only the state after.** OpenStreetMap and
  Wikidata keep each version whole this way, without repeats, but a
  diff or a revert then reads the previous revision too, and entries
  made outside edits, such as fixtures, would need a first revision.
- **Revisions holding only the patch,** as MusicBrainz keeps the old
  and new values in each edit. Small, but showing an entry as it was
  means replaying its history.
- **Reverting only the fields an edit changed.** Later edits to other
  fields would survive, but it raises the same problem of fields that
  must agree, and differs from the whole-entry check that approval
  makes.
- **Only moderators may revert.** Simpler, but contributors couldn't
  propose putting a mistake right.
- **Showing authors by their GitHub or Discord name.** No new field,
  but a GitHub profile's real name would become public, and accounts
  made by email have no such name.
- **No public authors.** The most private, but curators would get no
  credit for their work.
- **Preconditions through `If-Match` and `ETag`.** HTTP's own
  mechanism, but one header can't name several entries, and an `ETag`
  changes when a representation gains a member, which would put every
  waiting edit out of date.
- **Edits through `PATCH` on each entry's route.** Familiar, but an
  edit that spans a production and its cast has no single route, and
  the public, cacheable reads would share routes with writes.

## Consequences

- The M1 issues that follow build on it. #49 builds the tables, the
  routes that propose and withdraw edits, and the transaction that
  applies them, with its integration test. #50 builds the review
  queue; #51, history, diffs, reverts, and the `410` and `308`
  answers; and #52, the editor, which can propose an out-of-date edit
  again. #48 adds the public name to the license step, and #53 the
  limits for new accounts. The curators' guide (#57) explains the
  review rules and what counts as a source.
- ADR 0016 left review to this ADR, and its table says trusted
  editors' edits apply at once. Within that, a trusted editor's edit
  that removes or merges an entry waits for a moderator, so ADR 0016
  stands as written and this ADR adds the exception.
- The entries' representations gain `version`, a compatible change.
- A busy entry can put waiting edits out of date, and their authors
  have to propose them again.
- History grows with every edit, with an entry's representation stored
  twice in each revision. At the beta's scale, that is small.
- A link to a merged entry still leads to the entry it joined, and a
  link to a removed one says it's gone.
- Once signups open at the release candidate, anyone with an account
  can see waiting edits.
- The privacy policy
  ([#47](https://github.com/iangoodnight/dubbddb/issues/47)) says that
  an account's public name appears on its edits, and that edits stay
  when an account is deleted.
- Voting and promotion to trusted editor stay out of v1. Reviews are
  records of their own, so votes could sit beside them later.

## Links

- [#44](https://github.com/iangoodnight/dubbddb/issues/44): the issue
  this ADR was written under
- [ADR 0002](0002-catalog-model.md): the catalog, and the rule that
  every credit cites a source
- [ADR 0003](0003-graph-projection.md): graph jobs queued in the same
  transaction as the write
- [ADR 0005](0005-http-api-conventions.md): JSON Merge Patch and
  `ETag`s
- [ADR 0015](0015-contributed-data-under-cc0.md): the license, and
  facts taken from sources
- [ADR 0016](0016-accounts-and-sign-in.md): the roles, and the step
  after the first sign-in
- [RFC 7396](https://www.rfc-editor.org/rfc/rfc7396): JSON Merge Patch
- [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110): `308`, `409`,
  and `410`
- MusicBrainz:
  [how voting works](https://musicbrainz.org/doc/How_Voting_Works),
  [its conflict checks](https://github.com/metabrainz/musicbrainz-server/blob/master/lib/MusicBrainz/Server/Edit/CheckForConflicts.pm),
  and
  [its rule for beginners](https://github.com/metabrainz/musicbrainz-server/blob/master/admin/sql/updates/20240221-mbs-13492.sql)
- [OpenStreetMap API v0.6](https://wiki.openstreetmap.org/wiki/API_v0.6)
- Wikidata: [merging items](https://www.wikidata.org/wiki/Help:Merge);
  MediaWiki:
  [reverting](https://www.mediawiki.org/wiki/Help:Reverting)
- Wikipedia:
  [reliable sources](https://en.wikipedia.org/wiki/Wikipedia:Reliable_sources),
  [user access levels](https://en.wikipedia.org/wiki/Wikipedia:User_access_levels),
  and the anime project's
  [online reliable sources](https://en.wikipedia.org/wiki/Wikipedia:WikiProject_Anime_and_manga/Online_reliable_sources)
