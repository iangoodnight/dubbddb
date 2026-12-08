# 0002. A credit joins a person, a character, and a production

- Status: accepted
- Date: 2026-12-03

## Context

The fact at the center of dubbddb is a voice credit, and it connects
three things. Vegeta is voiced by Ryō Horikawa in the Japanese
original of Dragon Ball Z, by Brian Drummond in the Ocean dub, and by
Christopher Sabat in Funimation's dub. A link from a person to a
character can't record that, and neither can a language column on the
credit, because two of those versions are English.

Characters also outlive a single work: Vegeta appears in sequels and
films as well. And dubbddb is about dubs first. Its first curators
mostly watch dubs, so dub casts are what the site shows, but original
casts belong in the same model so they can be shown later without a
migration.

## Decision

The catalog has five core entities:

- **Person:** someone who voices characters, with aliases for stage
  names, romanizations, and names in their native script.
- **Work:** a series, film, or other title, with a `medium` column so
  games and western animation fit later.
- **Production:** one language version of a work, such as the Japanese
  original or one studio's English dub. It records its language and
  whether it is the original.
- **Character:** someone who appears in one or more works.
- **Credit:** a person voicing a character in a production, with a
  role and the name the person was credited as.

Every credit cites at least one source. The graph connects two people
through the productions they were both credited in. Exactly what
counts as a connection for degrees of separation gets its own ADR
alongside the explorer.

Dub productions are the focus. Original-language productions are
stored and validated like any other, but the site doesn't show them
until a follow-up after the explorer milestone.

## Considered alternatives

- **A credit as person × character.** The simplest graph, but it can't
  say which version a performance belongs to. Horikawa, Drummond, and
  Sabat would all be "Vegeta's voice," with no way to tell the casts
  apart.
- **A language on the credit instead of a production.** It separates
  Japanese from English, but not the Ocean dub from Funimation's. A
  production also gives a cast something to belong to, with its own
  studio and release details.
- **Dubs only.** Less to build now, but showing original casts later
  would mean migrating every credit. Modeling them now costs two
  columns and some tests.

## Consequences

- Casts belong to productions, so the explorer can show Funimation's
  cast apart from the Ocean dub's, and a path between two actors names
  the dubs they shared.
- Counterparts, the people who voiced the same character in different
  productions, follow from the model without extra data.
- Curators decide when two appearances are the same character. The
  editor will need guidance for that call.
- Original-language rows exist before anything displays them, so
  fixtures and tests have to cover them to keep them from rotting.
- Requiring a citation on every credit makes the editor stricter and
  the data easier to trust.

## Links

- [ADR 0001](0001-postgres-with-a-graph-read-model.md): where the
  catalog lives
- [ADR 0003](0003-graph-projection.md): how the catalog becomes a
  graph
