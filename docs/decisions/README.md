# Architecture decision records

This directory holds dubbddb's
[architecture decision records](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
(ADRs). An ADR captures one decision: what was chosen, the context
that drove it, the alternatives considered, and the consequences
accepted with it. ADRs explain the why; the code shows the what.

## When to write one

Write an ADR when a decision:

- constrains future code, so a new contributor would ask why;
- had real alternatives that were considered and rejected; or
- is hard to reverse, or reversing it has hidden costs.

Routine refactors, dependency updates, bug fixes, and style
preferences don't need one.

## Format

Each ADR follows
[Nygard's template](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions),
plus a "Considered alternatives" section from
[MADR](https://adr.github.io/madr/). Copy [`template.md`](template.md)
to start a new one. Keep each ADR to one decision; when two decisions
are related, write two ADRs and link them.

## Numbering

Files are named `NNNN-kebab-case-slug.md`, with a four-digit number
issued in order. Numbers are never reused, even when an ADR is
superseded or deprecated.

## Lifecycle

- **proposed:** under discussion and not yet binding.
- **accepted:** in force; the code should follow it.
- **superseded by NNNN:** replaced by a newer ADR, which links back to
  this one.
- **deprecated:** no longer applies, and nothing replaces it.

A merged ADR is append-only. To change a decision, write a new ADR
that supersedes it. Typo fixes, broken links, and status changes are
fine.

## Index

| ADR                                                               | Decision                                                                                 | Status                                       |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------- |
| [0001](0001-postgres-with-a-graph-read-model.md)                  | Postgres is the system of record, and Neo4j is a read model                              | accepted                                     |
| [0002](0002-catalog-model.md)                                     | A credit joins a person, a character, and a production                                   | accepted                                     |
| [0003](0003-graph-projection.md)                                  | graphile-worker projects catalog writes into Neo4j                                       | accepted                                     |
| [0004](0004-shared-zod-contracts.md)                              | Shared Zod schemas define the API contract                                               | accepted                                     |
| [0005](0005-http-api-conventions.md)                              | HTTP API conventions: the RFCs as written, with public reads cacheable by CDNs           | accepted                                     |
| [0006](0006-internationalization.md)                              | The web app is internationalized from the start, with Paraglide JS                       | accepted                                     |
| [0007](0007-branches-and-releases.md)                             | One trunk, merge commits, and releases triggered by tags                                 | accepted                                     |
| [0008](0008-name-casing.md)                                       | Postgres names are snake_case, and TypeScript names are camelCase                        | accepted                                     |
| [0009](0009-server-rendered-web-app.md)                           | The web app renders its pages on the server, with TanStack Start                         | accepted                                     |
| [0010](0010-radix-themes.md)                                      | The web app's components come from Radix Themes                                          | accepted                                     |
| [0011](0011-web-app-layout.md)                                    | The web app's code is organized by feature, with enforced import boundaries              | accepted, partly superseded by 0018          |
| [0012](0012-ruleset-on-main.md)                                   | A ruleset on `main` enforces the merge and check rules                                   | accepted                                     |
| [0013](0013-staging-on-fly.md)                                    | Staging runs on Fly.io, the web app included                                             | accepted                                     |
| [0014](0014-changesets-and-one-version.md)                        | Changesets record each change, and the API and the web app share one version             | accepted                                     |
| [0015](0015-contributed-data-under-cc0.md)                        | Contributed data is released under CC0 1.0                                               | accepted                                     |
| [0016](0016-accounts-and-sign-in.md)                              | Better Auth in the API signs people in by GitHub, Discord, or an emailed code            | accepted, partly superseded by 0024 and 0028 |
| [0017](0017-edits-review-and-history.md)                          | Every change is a cited edit, reviewed unless trusted, and kept as revisions             | accepted, partly superseded by 0023          |
| [0018](0018-tests-beside-code-and-libraries-behind-seams.md)      | Tests sit beside their code, and outside libraries behind seams                          | accepted                                     |
| [0019](0019-production-on-fly.md)                                 | Production runs on Fly.io in its own organization, deployed from releases                | accepted                                     |
| [0020](0020-monitoring.md)                                        | Sentry reports errors, and UptimeRobot checks that production answers                    | accepted                                     |
| [0021](0021-stories-in-storybook.md)                              | Stories in Storybook build and test the web app's components                             | accepted, partly superseded by 0026          |
| [0022](0022-visual-tests-in-chromatic.md)                         | Chromatic tests how the stories look, and publishes the Storybook                        | accepted                                     |
| [0023](0023-removals-a-person-asks-for.md)                        | A removal or correction that a person asks for clears the history too                    | accepted                                     |
| [0024](0024-mail-codes-and-invitation-links.md)                   | Proton sends the email, every account can sign in with a code, and invitations are links | accepted                                     |
| [0025](0025-a-provider-sends-people-back-to-a-page-that-posts.md) | A provider sends people back to a page that posts to the API                             | accepted                                     |
| [0026](0026-browser-tests-in-playwrights-chromium.md)             | The stories and the end-to-end tests run in the Chromium that Playwright pins            | accepted                                     |
| [0027](0027-shed-load-when-the-event-loop-is-behind.md)           | The API sheds load once its event loop has gone a second without catching up             | accepted                                     |
| [0028](0028-a-csrf-token-computed-from-the-session.md)            | A write that brings a session also brings a CSRF token computed from it                  | accepted                                     |
