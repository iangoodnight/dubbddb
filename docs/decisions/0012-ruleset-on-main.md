# 0012. A ruleset on `main` enforces the merge and check rules

- Status: accepted
- Date: 2026-12-07

## Context

[ADR 0007](0007-branches-and-releases.md) chose one long-lived branch,
merge commits, and releases triggered by tags. It also said that once
the repository could use rulesets, `main` would require a pull request
and passing checks and would refuse force pushes and deletion, and
that until then these rules were practice. Rulesets on a private
repository need a paid plan.

The repository became public on 2026-12-07, so a ruleset on `main` is
now enforced. Every commit on `main` is already signed, by its author
or, for the merge commits GitHub creates, by GitHub, so the ruleset
can require signatures too.

## Decision

A repository ruleset named `default branch` targets the default
branch, `main`. It is active, and nothing bypasses it, administrators
included. It enforces:

- **Pull requests only.** Every change reaches `main` through a pull
  request, and a pull request merges only with a merge commit, the
  method ADR 0007 chose. No approval is required, since the project
  has one maintainer, who cannot approve their own pull requests.
  Every review thread is resolved before the merge.
- **Signed commits.** Every commit on `main` has a verified signature.
  A merge commit brings the branch's commits in as they are, so each
  keeps its author's signature, and GitHub signs the merge commit
  itself.
- **Passing checks on an up-to-date branch.** The CI jobs `check`,
  `e2e`, and `migrations` pass, reported by GitHub Actions, on a
  branch that is up to date with `main`.
- **No force pushes, and no deletion of `main`.**

The repository's settings match: **Create a merge commit** is the only
merge button, and secret scanning, push protection, and private
vulnerability reporting are on.

## Considered alternatives

- **An administrator bypass.** It would let the maintainer push a fix
  straight to `main`, or merge with a failing check. But any tool or
  agent acting with the maintainer's credentials would get the same
  bypass. Switching the ruleset off for an emergency leaves a record
  in the ruleset's history instead.
- **Checks without the up-to-date requirement.** A branch tested
  against an older `main` could merge and break it.
- **Required approvals.** They need a second reviewer the project does
  not have.
- **Linear history.** It forbids merge commits, which ADR 0007 chose.

## Consequences

- A pull request that falls behind `main` has to be brought up to date
  before it merges: with **Update branch**, or by merging `main` in or
  rebasing onto it locally. A Dependabot pull request takes
  `@dependabot rebase`.
- An unsigned commit blocks the merge, so a contributor needs commit
  signing set up before opening a pull request.
- Adding or renaming a CI job means updating the ruleset's required
  checks in the same change, or merges wait for a check that never
  reports.
- Getting around the rules in an emergency means switching the ruleset
  off, and back on afterwards.

## Links

- [#33](https://github.com/iangoodnight/dubbddb/issues/33): the issue
  this ADR was written under
- [ADR 0007](0007-branches-and-releases.md): the branch model this
  ruleset enforces
- [`CONTRIBUTING.md`](../../CONTRIBUTING.md#pull-requests): what the
  ruleset asks of a pull request
- [GitHub: available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
