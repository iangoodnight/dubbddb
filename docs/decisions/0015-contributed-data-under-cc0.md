# 0015. Contributed data is released under CC0 1.0

- Status: accepted
- Date: 2026-12-10

## Context

From the curators' beta on, invited curators add to dubbddb's catalog
through an editor, where every change is a proposed edit with at least
one citation. The catalog is published under whatever license its
contributors agree to, and that license is hard to change once they
have contributed under it. A more permissive license needs the
agreement of everyone who contributed, and a stricter one can't take
back what was already published. When OpenStreetMap moved from CC
BY-SA to the Open Database License in 2012, the data of contributors
who didn't agree was removed.

The repository is under the MIT License, and its README and
CONTRIBUTING name no other. It holds code, docs, and fictional
fixtures; contributed data never enters it. Production's catalog
starts empty, so everything in it comes through an edit.

What a curator contributes is facts. The catalog's fields
([ADR 0002](0002-catalog-model.md)) are names and aliases, titles,
language tags, media, roles, and citations: a source's title, its URL
where there is one, and where in the source a credit appears, such as
"Episode 1, end credits". The catalog holds no prose and no images.
Copyright covers expression, not facts, so a single credit carries no
copyright. Some jurisdictions, the EU and the UK among them, also
grant a database right, which protects a substantial part of a
database that took substantial investment to make. A license over the
catalog therefore matters most for copies of the whole, such as the
data dumps the roadmap promises after 1.0.0.

Wikidata, which the catalog will link to by item id, publishes its
structured data under CC0 and accepts no data under any other license.
Catalogs of credits like dubbddb's have made the same choice:
MusicBrainz releases its core data under CC0, and Discogs its monthly
data dumps. Wikipedia publishes its articles, which are prose, under
CC BY-SA.

## Decision

- **Contributed data is released under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).**
  Contributors dedicate their contributions to the public domain,
  waiving copyright and database rights as far as the law allows, with
  CC0's fallback license where it doesn't. The catalog as a whole is
  released the same way: the maintainer waives any rights in it as a
  compilation or a database. Anyone may copy, change, and use the
  catalog for any purpose without asking. dubbddb asks reusers to
  credit it where they can, as a courtesy, not a condition.
- **The license covers everything submitted through the editor or the
  review queue:** entries (people, characters, works, and
  productions), credits, citations, and the notes that go with edits
  and reviews. Account details aren't contributions; the privacy
  policy covers them. The repository, with its code, docs, and
  fictional fixtures, stays under the MIT License.
- **An edit takes facts from its sources, never their expression.**
  From a show's end credits, an edit takes who voiced which character
  in which production, and the name each was credited under, and it
  cites the credits: the show, the episode, and where in it they
  appear. An edit never copies a source's text, images, or layout, and
  never a substantial part of another database. What counts as a
  source is for the edit model and the curators' guide to say.
- **Every account agrees once, at signup,** with an unticked checkbox
  that links to CC0's legal code. It states that the contributor
  releases what they contribute under CC0 1.0, for anyone to use for
  any purpose without asking or giving credit; that the release can't
  be withdrawn; and that they add only facts from the sources they
  cite, never text or images copied from them. An account can't edit
  until it agrees. That holds for accounts made through GitHub or
  Discord, and for the admin made by the bootstrap command.
- **The account records the agreement:** which license, by its SPDX
  identifier (`CC0-1.0`), and when. The API refuses an edit from an
  account that hasn't agreed to the license in force, so if new
  contributions ever came under another license, each account would
  agree again before its next edit.
- **Every edit form states the license** beside its submit button,
  with links to the legal code and the curators' guide. It has no
  checkbox of its own; the agreement made at signup covers each edit.
- **The license is stated wherever the data is.** The README and
  CONTRIBUTING name it from this decision on. Once the API serves
  contributed data, its OpenAPI document names CC0 1.0 in its
  description; the document's `info.license` stays MIT, the license of
  the code and the document. Each data dump carries the license.
- **The catalog will be published as data dumps under CC0 1.0** after
  1.0.0, once it holds enough to be worth dumping: every published
  entry, credit, and citation, without any account's details. Their
  format, their schedule, and whether they include history are decided
  when they are built.

## Considered alternatives

- **CC BY-SA 4.0,** the license of Wikipedia's articles. Reusers would
  have to credit dubbddb, and whatever they shared that was built on
  the catalog would carry the same license, which keeps the catalog
  out of closed products. Version 4.0 covers database rights, so those
  conditions would bind a copy of a substantial part where a database
  right arises. They would bind nothing on a single credit, which is a
  fact, yet the API, the dumps, and everything built on them would
  need an attribution rule. The license would keep the catalog out of
  Wikidata, and moving to CC0 later would need every contributor's
  agreement.
- **The Open Database License 1.0,** OpenStreetMap's: share-alike
  written for databases, with their contents under a license of their
  own. It has CC BY-SA's costs, Wikidata's refusal included, and fewer
  reusers know it.
- **CC BY 4.0:** credit without share-alike. It needs the same
  attribution rules and keeps the catalog out of Wikidata just the
  same, without keeping derivatives open.
- **A split, as MusicBrainz has:** CC0 for the core data, and a
  non-commercial share-alike license for annotations, tags, ratings,
  and edit history. dubbddb's catalog has no prose to split off, and
  the notes on edits and reviews are short and belong with the edits
  they explain.
- **The MIT License, as the code has.** It is written for software: it
  asks for its notice in every copy or substantial portion of "the
  Software", and it says nothing about data or database rights.

## Consequences

- Reusers need no permission and owe no attribution. The API, the
  dumps, preview cards, and anything else built on the catalog carry
  no conditions, and no surface needs an attribution rule.
- The catalog can flow into Wikidata, and from there to Wikipedia and
  everything else that reads Wikidata.
- Anyone may take the catalog into a closed product without giving
  anything back or crediting it. The courtesy request and the dumps,
  which keep an open copy within everyone's reach, are what dubbddb
  has against that.
- The choice is effectively permanent. What was contributed under CC0
  stays under CC0, and a stricter license could cover only new
  contributions, splitting the catalog in two.
- Contributors keep no rights in what they contribute. Signup says so
  before a first edit, and so does the curators' guide.
- Sign-in through GitHub or Discord creates an account without a
  signup form, so the agreement needs a step of its own after the
  first sign-in, and the edit routes check it. The ADR on accounts and
  sign-in places that step.
- CC0 waives only what contributors and the maintainer hold under
  copyright and database law. It changes nothing about privacy: the
  catalog names real people, so corrections and removals go through
  the channel the privacy policy names.
- The dumps are a promise to curators: the catalog can outlive the
  site.

## Links

- [#42](https://github.com/iangoodnight/dubbddb/issues/42): the issue
  this ADR was written under
- [ADR 0002](0002-catalog-model.md): the catalog model, and the
  citation on every credit
- [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/legalcode)
- [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode)
- [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
- [Wikidata: Licensing](https://www.wikidata.org/wiki/Wikidata:Licensing)
- [MusicBrainz: Data License](https://musicbrainz.org/doc/About/Data_License)
- [OpenStreetMap Foundation: About the license change](https://osmfoundation.org/wiki/About_The_License_Change)
