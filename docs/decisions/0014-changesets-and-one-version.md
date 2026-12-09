# 0014. Changesets record each change, and the API and the web app share one version

- Status: accepted
- Date: 2026-12-09

## Context

[ADR 0007](0007-branches-and-releases.md) releases from tags: each
milestone raises the minor version, fixes between milestones are patch
releases, and 1.0.0 is the public launch. The first release, 0.1.0,
ends the walking skeleton. A release has to say what changed since the
one before, so the project needs changelogs.

The workspace has seven packages, all private. Two are deployed: the
API, whose clients see its routes and documents, and the web app,
whose readers see its pages. The other five are internal: the shared
contracts, the database and graph packages, the test helpers, and the
end-to-end tests. None of them is released on its own.

Several pull requests are often open at once. Each one that changes
something a reader would notice should say so as it lands, not leave
it to be remembered at release time.

## Decision

- **Changesets records each change.** A pull request that changes the
  API or the web app adds a changeset, with `pnpm changeset`, naming
  the app and saying what a reader of that app would notice; one with
  nothing to note adds an empty changeset. CI fails a pull request
  that changes either app without a changeset. Dependabot's pull
  requests are exempt, and so are release pull requests, which use the
  changesets up.
- **The API and the web app share one version,** as a fixed group, so
  a release has one number. The internal packages are ignored: they
  keep version 0.0.0 and need no changeset. A change to one of them
  that a reader would notice is described under the app it reaches.
- **Bump types follow ADR 0007.** A pull request's changeset is a
  patch. The release that ends a milestone adds a changeset with the
  minor bump, describing the milestone.
- **A release is a pull request** that runs `changeset version`, from
  an issue like any other change. It moves both apps' versions and
  writes their changelogs, `apps/api/CHANGELOG.md` and
  `apps/web/CHANGELOG.md`, from the changesets, which it deletes. Once
  it merges, a signed, annotated tag, `vX.Y.Z`, marks the merge
  commit, and a GitHub Release carries the version's changelog
  entries. Changesets' own tags, one per package, aren't used.

## Considered alternatives

- **A changelog kept by hand,** in the Keep a Changelog format: one
  file for the whole product, and no tooling. But pull requests open
  at the same time all edit the same `[Unreleased]` list and conflict
  over it, and only a checklist item would ask a pull request for its
  entry.
- **All seven packages in the fixed group.** Every package would move
  with each release, and five of the seven changelogs would only ever
  say that nothing changed.
- **Bump types chosen by semver for each change,** the usual habit
  with Changesets. Any feature would make the next release a minor
  one, even a release of fixes between milestones, against ADR 0007.
- **A release pull request that `changesets/action` opens,** as the
  maintainer's packages on npm have. It needs GitHub Actions allowed
  to open pull requests, a settings change, and a commitlint exemption
  for its commit. It can wait for the first release that deploys
  production.

## Consequences

- A pull request that changes the API or the web app carries its own
  note of what changed, and pull requests open at the same time never
  conflict over a changelog.
- Each app's changelog speaks to its own audience: the API's to its
  clients, the web app's to readers. A release's notes on GitHub
  gather both.
- The root and internal packages stay at 0.0.0, so the apps' version
  is the release's version. The API reports it in `GET /health` and in
  its OpenAPI document.
- A change to docs, CI, or an internal package alone needs no
  changeset, so whether a reader would notice it is the author's call.
- Contributors have to know the bump rule. CONTRIBUTING states it, and
  the release pull request adds the minor changeset.
- The changeset check exempts Dependabot and release pull requests by
  name; another kind of automated pull request would need the same.

## Links

- [#40](https://github.com/iangoodnight/dubbddb/issues/40): the issue
  this ADR was written under
- [ADR 0007](0007-branches-and-releases.md): branches, releases, and
  version numbers
- [`CONTRIBUTING.md`](../../CONTRIBUTING.md#releases): adding a
  changeset, and cutting a release
- [Changesets](https://github.com/changesets/changesets)
- [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
