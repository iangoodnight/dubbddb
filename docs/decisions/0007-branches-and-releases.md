# 0007. One trunk, merge commits, and releases triggered by tags

- Status: accepted
- Date: 2026-12-04

## Context

dubbddb needs to keep merging and releasing apart. A merged pull request
shouldn't reach production until someone decides to release it, and "what is in
production?" should have a short answer.

delve-moar gets that guarantee from two long-lived branches: `dev` takes pull
requests, and `main` moves only through a release pull request. That costs two
pull requests per release, a CI check that only `dev` merges into `main`, and a
merge back from `main` after each release.

Work here starts from an issue and lands through a pull request, as
`CONTRIBUTING.md` describes. Commits are signed by the person who makes them,
and a pull request may carry several commits that are meant to stay separate,
such as one ADR per commit.

## Decision

- **One long-lived branch.** `main` is the only long-lived branch, and it is
  always deployable. Work happens on short-lived branches named
  `<type>/<issue>-<slug>`, one per issue, which are deleted once merged.
- **Merge commits.** Pull requests merge with a merge commit once CI passes. The
  branch's commits reach `main` unchanged, with their signatures, and the merge
  commit records the pull request.
- **Staging follows `main`.** Every push to `main` deploys to staging.
- **Production follows releases.** Production deploys only when a GitHub Release
  is published for a `vX.Y.Z` tag on `main`. Rolling back means redeploying an
  earlier release.
- **Versions.** Versions follow semver. While dubbddb is in development, each
  milestone raises the minor version (0.1.0 for the walking skeleton), fixes
  between milestones are patch releases, and 1.0.0 is the public launch.
- **Enforcement.** Once the repository can use rulesets, which on a private
  repository needs a paid plan, `main` requires a pull request and passing
  checks and refuses force pushes and deletion. Until then these rules are
  practice.

## Considered alternatives

- **delve-moar's `dev` and `main` branches.** The same guarantee, but tags
  already separate releasing from merging, so a second long-lived branch would
  add a pull request per release, a guard check, and back-merges for nothing
  more.
- **Deploying every merge to production.** The simplest pipeline, but every
  merge becomes a release whether or not it is ready.
- **Rebase merges.** A linear history, but GitHub re-creates the commits it
  rebases and can't sign them, so every merged commit would lose its signature.
- **Squash merges.** One commit per pull request on `main`, but a pull request
  built from separate commits, such as one ADR per commit, would collapse into
  one.

## Consequences

- Staging always shows the tip of `main`, and production shows the latest
  published release.
- `main` has to stay deployable. Work that isn't ready stays on its branch.
- History isn't linear. `git log --first-parent main` reads as one entry per
  pull request, and each commit keeps its signature.
- `main` is never rewritten. Undoing a change takes a new commit, and undoing a
  release takes a new release or a redeploy of an older one.
- Releasing is a deliberate manual step: tag, then publish the release. It can
  be automated later without changing this model.
- Until rulesets are available, nothing technical stops a merge with failing CI,
  so the rule depends on review discipline.

## Links

- [`CONTRIBUTING.md`](../../CONTRIBUTING.md): branches, commits, and pull
  requests
- [delve-moar ADR 0009: branch model](https://github.com/iangoodnight/delve-moar/blob/dev/docs/decisions/0009-branch-model.md)
- [GitHub: about merge methods](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/about-merge-methods-on-github):
  rebase merges and signature verification
