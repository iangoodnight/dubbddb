# 0022. Chromatic tests how the stories look, and publishes the Storybook

- Status: accepted
- Date: 2026-12-20

## Context

Every story is a test in Chrome
([ADR 0021](0021-stories-in-storybook.md)): it fails when it can't
render, when its play function fails, when axe finds a violation, or
when it writes to the console. None of those notice a change in how a
component looks. A color that shifts, a margin that grows, or a label
that wraps differently passes every test, and a reviewer approving a
change can't open every state it touches, in both color schemes.

Seeing those changes takes an image of each story, compared with an
image someone accepted. The comparison has to run on every change, and
accepting a new image has to be a reviewer's decision, not a file that
a command can regenerate.

Chromatic, from the team that maintains Storybook, takes an image of
each story in its own browsers on every build, compares it with the
accepted one, and asks a person to accept or deny each difference. It
also hosts each build's Storybook. Its free plan gives 5,000 snapshots
a month, in Chrome only, and once they run out, testing pauses until
the month turns. Its Starter plan, $179 a month, gives 35,000 and adds
Safari, Firefox, and Edge. TurboSnap, on by default since version 19
of its CLI, snapshots only the stories a change can affect: it counts
each snapshot it copies from the last build as a fifth of one, and
skips a build that touches no story's files.

## Decision

### Chromatic, for visual tests and the published Storybook

The web app's stories are snapshotted in Chromatic, on the free plan,
and Chromatic hosts the Storybook built from `main`.

- **Every story, unless its file says otherwise.** A story file that
  turns snapshots off (`disableSnapshot`) says why, as a story that
  can't pass axe yet does. The graph's stories are off, since WebGL
  draws differ from one GPU and driver to the next, and they stay
  smoke tests. A page that shows the graph among other things can
  ignore its canvas instead (`ignoreSelectors`) and compare the rest.
- **Two modes, the story tests' pairs:** light in English, and dark in
  the pseudo-locale, so each story has a snapshot in each color
  scheme, and one with the pseudo-locale's longer text.
- **A person accepts each change,** in Chromatic. Pull requests merge
  with merge commits ([ADR 0007](0007-branches-and-releases.md)), so
  changes accepted on a branch carry over to `main`, and nothing is
  accepted automatically.
- **Not a required check yet.** Chromatic reports on each commit it
  builds (`UI Tests`), but the ruleset on `main`
  ([ADR 0012](0012-ruleset-on-main.md)) doesn't require it: once a
  month's snapshots run out, a required status would wait until the
  month turns. A month of builds shows whether the free plan covers
  the project before the check becomes required.

### The workflow

- **A workflow of its own, on every push to a branch.** A pull
  request's run builds a merge commit that GitHub makes for the run,
  which TurboSnap's setup rules out. A push builds the commit pushed,
  and a pull request shows the result for its head.
- **The CLI from the lockfile:** `chromatic` in the catalog, under
  pnpm's release-age and trust policies, like every other package.
  Storybook is built first, through Turbo and with its stats, so the
  messages compile before it and TurboSnap can trace each story's
  modules.
- **The project token** is a secret of the `chromatic` environment,
  and a Dependabot secret as well, since runs that Dependabot starts
  get only Dependabot's secrets. Only the step that runs Chromatic
  sees it, and Dependabot's updates show their visual changes in their
  own pull requests.

### The published Storybook

The Storybook built from `main` is published at Chromatic's link for
the branch, which the README links. It is public, as the repository
is, and its pages ask search engines not to index them. Its stories
show only fictional data.

## Considered alternatives

- **No visual tests,** as before. Nothing to run or pay for, but a
  change to how a component looks goes unnoticed unless a reviewer
  opens the state that shows it.
- **Screenshots in the repository,** taken in Vitest's browser mode
  (`toMatchScreenshot`). No service and no cap, but each baseline is
  an image committed beside the code, made in one fixed environment
  for the comparison to hold, and the command that updates them
  accepts every change at once, without a reviewer.
- **Chromatic's GitHub Action.** It sets up a pull request's build
  itself, but runs a copy of the CLI bundled inside it, which pnpm's
  policies don't cover.
- **Chromatic on pull request events,** beside the other jobs in
  `ci.yml`. Each run would build GitHub's merge commit, which
  TurboSnap's setup rules out, or check out the pull request's head
  instead, a workaround that Chromatic's docs disagree about.
- **Snapshots only for the stories that opt in.** Fewer snapshots, but
  Chromatic leaves a story out by a parameter, not by Storybook's
  tags, so each file, the shared components' included, would opt in
  with one, and a new component's stories would go untested until
  someone added it.

## Consequences

- Visual tests cost nothing a month. Past 5,000 snapshots in a month,
  testing pauses until the month turns; the Starter plan lifts the
  cap.
- A pull request that changes how a component looks needs a person in
  Chromatic: its `UI Tests` status stays pending until someone accepts
  or denies each change there. The accepted images live in Chromatic,
  not in the repository.
- The first ten builds snapshot every story; TurboSnap starts after
  them. It reads what changed since the last build, so the workflow
  checks out the whole history. The message files, which Paraglide
  compiles into a folder git ignores, are outside what TurboSnap can
  trace, so they're listed as `externals`: a change to one snapshots
  every story.
- Chromatic posts its statuses through the GitHub account that linked
  the project; its GitHub App isn't installed.
- The token reaches Dependabot's runs too, though only the step that
  runs Chromatic.

## Links

- [#71](https://github.com/iangoodnight/dubbddb/issues/71): visual
  tests and the published Storybook
- [ADR 0021](0021-stories-in-storybook.md): stories in Storybook
- [ADR 0007](0007-branches-and-releases.md): merge commits
- [ADR 0012](0012-ruleset-on-main.md): the ruleset on `main`
- [Chromatic: pricing](https://www.chromatic.com/pricing)
- [Chromatic: TurboSnap](https://www.chromatic.com/docs/turbosnap)
- [Chromatic: modes](https://www.chromatic.com/docs/modes)
- [Chromatic: branching and baselines](https://www.chromatic.com/docs/branching-and-baselines)
