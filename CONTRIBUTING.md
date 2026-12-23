# Contributing to dubbddb

dubbddb is in early development, and most of what exists so far is
tooling. This guide covers how work is planned, committed, and merged.

Everyone taking part agrees to follow the
[Code of Conduct](CODE_OF_CONDUCT.md). Report security problems
privately, as [SECURITY.md](SECURITY.md) describes, not in an issue.

## Setup

Follow the [Development](README.md#development) steps in the README:
Node 26, pnpm 12, `pnpm install`, which also installs the git hooks,
and `pnpm browser:install`, which downloads the Chromium that the
end-to-end tests and the stories run in. The hooks run on every commit
and push:

- **pre-commit:** ESLint fixes and Prettier formats the staged files.
- **commit-msg:** commitlint checks the message.
- **pre-push:** `pnpm check` runs the format check, lint, type check,
  and knip.

`pnpm test` runs the tests. They start their own Postgres and Neo4j in
Docker through Testcontainers, apart from the local stack, so Docker
has to be running. CI runs them on every pull request. Each test sits
in a `__tests__` folder beside the code it tests, and a package's test
setup and helpers in its `src/testing`
([ADR 0018](docs/decisions/0018-tests-beside-code-and-libraries-behind-seams.md)).

Each test starts from the same state, whatever ran before it: before
every test, Vitest resets mocks, restores spies, and puts back stubbed
globals and environment variables. Test files, and the tests in each,
run in a random order. A run prints its seed, and
`pnpm exec vitest run --sequence.seed=<seed>` in the package's folder
replays a failure that depends on the order.

A test that writes to `console.error` or `console.warn` fails, with
what it wrote, and so does a web app test in which jsdom reports
something it can't do. React and the libraries report problems there,
and a test that passes would let them scroll by unread. A test that
expects output takes it with `takeConsoleCalls` from
`@dubbddb/testing/console`, and asserts it.

A test that asserts nothing while it runs fails too, so an `expect` in
a callback that never ran can't pass unnoticed. A test that checks
only types goes in a `*.test-d.ts` file beside the others, which `tsc`
checks and Vitest doesn't run.

`pnpm test` also measures coverage: how much of each package's `src`
its tests run, apart from generated files and entry points such as the
API's `server.ts`. Each package prints the files that its tests don't
fully cover, and writes an HTML report to its `coverage/` folder. Its
`vitest.config.ts` sets thresholds for statements, branches,
functions, and lines, and the tests fail when coverage falls below any
of them. When your tests cover more, raise the thresholds to the new
figures, rounded down to a whole percent, in the same pull request.
Lower one only when removing tested code brings a figure down, and say
so in the commit message. Running a single test file with
`pnpm exec vitest run` skips coverage, since part of a package's tests
can't meet its thresholds.

`pnpm e2e` runs the end-to-end tests in Chromium, against the web
app's production build, the API, and both databases. A test fails if
its page logs an error, or if axe finds that it breaks WCAG 2.2 at
level A or AA, or one of axe's best practices, in English or in the
pseudo-locale.
[Local development](docs/recipes/local-development.md#tests) has the
details.

`pnpm check`, `pnpm test`, `pnpm test-storybook`, and
`pnpm build-storybook` run through Turborepo, which caches each
package's results in `.turbo/` and reruns a task only when its inputs
change. Turborepo sends anonymous usage data unless you run
`pnpm exec turbo telemetry disable` or set
`TURBO_TELEMETRY_DISABLED=1`.

## Stories

The web app's components are built and tested as stories in Storybook
([ADR 0021](docs/decisions/0021-stories-in-storybook.md)). A story
renders one state of one component and is named for it, as in `Empty`
or `WithFieldErrors`. The first story in a file is the component's
usual use.

- **What gets a story:** each component in `apps/web/src/components`,
  for each of its variants and states, and a feature's component that
  has more than one state or takes input, such as a form, a dialog, a
  picker, or the graph. Routes, loaders, providers, and hooks get
  none, and neither do the files in `src/components/ui`, which only
  re-export the UI kit: its docs page shows how the app uses it.
- **Where stories sit:** in `<component>.stories.tsx`, beside the
  component, in CSF 4 (`preview.meta()` and `meta.story()`), with
  JSDoc on the component and on each of its props.
  `.storybook/preview.tsx` wraps every story in what every page has,
  such as the theme, the router, and the locale, so a story never
  builds its own.
- **Which test covers what:** logic with many cases belongs to a unit
  test, and a journey across pages to an end-to-end test. One
  component in a browser, its layout, focus, and keyboard, belongs to
  its stories, with a play function for the behavior that matters,
  such as a form's validation or a pending submit.

`pnpm check` fails when no story or MDX docs page imports a component
in `apps/web/src/components`: any `.tsx` file there other than a story
or a test. A component that needs no story, such as a thin wrapper,
goes in the allowlist in `apps/web/scripts/check-stories.config.ts`,
with the reason it has none. The check also fails on an entry whose
component is gone or has a story, and on one that gives no reason.

`pnpm test-storybook` runs every story as a test in Chromium, twice:
in light mode and English, and in dark mode and the pseudo-locale. A
story fails on an error while it renders, a failed play function,
anything axe finds against WCAG 2.2 at level A or AA or its best
practices, or anything written to `console.error` or `console.warn`. A
story that can't pass axe yet sets `parameters.a11y.test` to `'todo'`
and links its issue. `pnpm web:storybook` runs Storybook at
[http://localhost:6006](http://localhost:6006), whose toolbar switches
the theme and the locale, and `pnpm build-storybook` builds it as CI
does.

On every push to a branch, Chromatic snapshots each story in both of
those modes, and compares each snapshot with the one last accepted
([ADR 0022](docs/decisions/0022-visual-tests-in-chromatic.md)). When
one differs, the commit's `UI Tests` status stays pending until
someone reviews the change in Chromatic, through the status's link. It
passes once every change is accepted, and fails if one is denied; the
next build compares with the accepted snapshot again. The ruleset
doesn't require the status yet, so accept a pull request's changes
before merging it: the merge commit carries what its branch accepted
to `main`. A change merged unaccepted shows up on `main`, and on every
branch cut from it after, until someone accepts it there. A pull
request from a fork gets no `UI Tests` status, since only pushes to
this repository run Chromatic: its changes show up on `main` once it
merges.

Stories that can't be compared from one build to the next turn
snapshots off with `parameters.chromatic.disableSnapshot`, with a
comment saying why, as the graph's stories do: WebGL draws differ from
one GPU and driver to the next. A story that shows the graph among
other things ignores its drawing area with
`parameters.chromatic.ignoreSelectors` instead, and compares the rest.
[Chromatic](docs/recipes/chromatic.md) covers the project, its token,
and the free plan's monthly cap.

## Dependencies

Every dependency version lives in the catalog in
`pnpm-workspace.yaml`, and manifests refer to it with `catalog:`. pnpm
installs a release only once it is three days old, except for
`@goodnight-dev` packages, and refuses a release whose trust level is
lower than the package's earlier releases. Dependabot proposes updates
every Monday.

The apps import an outside package only through a seam: a folder in
`src/lib`, named for what it does, which exports an interface of the
app's own, or `src/components/ui`, which wraps the UI kit. Only the
frameworks each app is written in, listed in `eslint.config.ts`, are
imported anywhere, and only tests import the tools that run tests. The
lint refuses any other import, so a new library comes with its seam,
or with a line on that list, in the pull request that brings it
([ADR 0018](docs/decisions/0018-tests-beside-code-and-libraries-behind-seams.md)).

## Code style

ESLint and Prettier settle most questions of style, at their strictest
settings, and Redocly CLI lints the API's OpenAPI document with every
one of its rules. Every ESLint rule is an error, including those a
preset ships as warnings. The pre-commit hook fixes what it can. A few
conventions are worth knowing before the linters point them out:

- **Names:** camelCase for variables, functions, and properties, and
  PascalCase for types. A module-level constant is camelCase too,
  unless it's an enum-like object such as `HttpStatus`, which is
  PascalCase with UPPER_CASE members, or a named number, which may be
  UPPER_CASE. Property names that mirror an outside format keep it,
  such as environment variables, error codes, and HTTP headers.
  Postgres names its tables and columns in snake_case, and Kysely
  converts ([ADR 0008](docs/decisions/0008-name-casing.md)).
- **Numbers:** every number gets a name, as a `const` or as the key of
  an object literal. Only -1, 0, and 1 go without one. HTTP status
  codes come from `HttpStatus` in `@dubbddb/contracts`.
- **Imports:** side effects come first, then packages, then parent
  modules, then siblings, with a blank line between the groups. Types
  are imported and exported in statements of their own: a module's
  `import type` comes right before the import of its values.
  `pnpm lint:fix` puts imports in order, but doesn't split them.
- **Unused code:** knip, which `pnpm check` runs, fails on a file that
  nothing loads, an export that no other module imports, a dependency
  that a manifest declares and its code never imports, a package
  imported without being declared, and an import cycle. A module
  exports only what another module imports. A file that a tool loads
  by its name or path, such as a migration or a script run by hand, is
  an entry in `knip.config.ts`, with the reason, and an entry that no
  longer matches a file fails the check too.
- **Read-only types:** every type the code declares, and every
  parameter's type, is read-only all the way down: its members are
  `readonly`, its arrays and records read-only, and a type read from a
  Zod schema is wrapped in `ReadonlyDeep` from `@dubbddb/contracts`. A
  change makes a new value instead of assigning to one that someone
  else may hold, so a function never changes what its caller passed
  in, and a helper that collects values keeps its own list and hands
  it back read-only. A callback's parameters keep the types that a
  library's signature gives them. A library's object that the code
  calls methods on, such as the database client or Fastify's app,
  counts as read-only once it's listed in `eslint.config.ts`, with the
  reason.
- **Doc comments:** in TSDoc's form, on every export. One that fits
  within 80 columns stays on one line, as `/** ... */`, and a longer
  one starts each line with `*`. The lint joins a short one written
  across lines and adds a missing `*`, and it refuses a tag that it
  doesn't know or that a type makes redundant, such as `@type`. A
  package's name goes in backticks, since TSDoc reads `@` as the start
  of a tag.
- **TODOs:** a TODO names its issue, as `TODO(#123)`, so the work it
  marks can be found. The lint refuses a bare one.
- **Complexity:** a function's cyclomatic complexity is at most 10,
  its blocks nest at most three deep, callbacks nest at most four
  deep, and a `try` block branches at most twice, in tests too. Split
  a function that grows past these.
- **Parameters:** a function takes three at most. One that needs more
  takes an options object, which names each value where it's called.
- **Loops that await:** `await` inside a loop is an error. Steps that
  must run one at a time, such as rows that later rows point to or
  statements in one transaction, go through `inOrder` from
  `@dubbddb/db`, which says so where it's called. Steps that can
  overlap run together with `Promise.all`.
- **Promises:** a promise is awaited, returned with `return await`, or
  handled with `.catch`, and `void` doesn't count. A call whose
  promise is safe to leave, such as one of Fastify's reply setters, is
  named in `eslint.config.ts`, with the reason.
- **HTTP routes:** follow the
  [HTTP API conventions](docs/conventions/http-api.md).
- **Overrides:** when a rule has to give way, break it at one site, a
  line or a function, and never for a file or the whole repository.
  The disable directive names the rule and says why after `--`. A
  reason that needs several lines goes in an `/* eslint-disable */`
  block comment, with `/* eslint-enable */` after the site.
  Performance is a reason, and an override for it cites the benchmark
  that shows the difference.

## GitHub Actions

CI's `workflows` job checks the workflow files in `.github/workflows/`
and Dependabot's config with two tools.
[actionlint](https://github.com/rhysd/actionlint) checks the
workflows' syntax and expressions, and the scripts in `run` steps,
through shellcheck. [zizmor](https://docs.zizmor.sh) looks for
security problems, such as template injection, permissions broader
than a job needs, and actions that a moved tag can change, at its
strictest persona, `auditor`. The git hooks don't run them. To run
them by hand from the repository's root, with Docker running and the
[GitHub CLI](https://cli.github.com) signed in:

```sh
GH_TOKEN="$(gh auth token)" uvx zizmor@1.33.1 --persona auditor --strict-collection .
docker run --rm -v "$PWD:/repo:ro" -w /repo rhysd/actionlint:1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667 -color
```

`uvx` comes with [uv](https://docs.astral.sh/uv/). zizmor's online
audits, which look up each action's pin, its version comment, and its
advisories on GitHub, need the token. Without one, zizmor skips them,
and says so only in a one-line warning about offline mode. The
commands run the versions CI runs. When the `workflows` job moves to a
new actionlint image, or Dependabot moves `zizmor-action` to a release
that installs a newer zizmor, update them here too.

zizmor reads its settings from `.github/zizmor.yml`. When a finding is
wrong for its line, ignore it on that line, with the reason in the
same comment, such as `# zizmor: ignore[artipacked] <why>`. Never
ignore one in `zizmor.yml`, where the reason would sit far from the
line.

The tools don't check everything. A job's `name` is its check's name,
and the ruleset on `main` requires checks by name, so renaming a
required job means changing the ruleset with it. Each job sets
`timeout-minutes` to a few times its usual run, five minutes at least.
And each permission a job asks for has a comment saying why,
`contents: read` included.

## Workflow

Each piece of work starts as an issue, opened from one of the forms:
feature request, task, or bug report. Write each paragraph and list
item of it on one line, and let the page wrap it: GitHub shows every
line break in an issue as it is, so text wrapped at 72 columns, as a
commit message is, reads as short, ragged lines. Branch off `main`
with a name made of the Conventional Commits type, the issue number,
and a short slug:

```text
<type>/<issue>-<slug>
```

For example, `feat/12-actor-page`. One issue gets one branch and one
pull request. Keep pull requests small enough to review in one
sitting.

## Commits

Commits follow
[Conventional Commits](https://www.conventionalcommits.org/), and
commitlint enforces the format, in the `commit-msg` hook as you commit
and again in CI's `commits` job, for every commit of a pull request:

- The header is `type(scope): subject`, at most 72 characters, with
  the subject in the imperative and no closing period.
- A scope is optional. When there is one, it must be one of the scopes
  listed in `commitlint.config.ts`, such as `api`, `db`, or `web`.
- The body says why the change is needed, not only what it does.
- The last line is a `refs: #<issue>` trailer, in lowercase, that
  names the issue. It links the commit to the issue without closing
  it; the pull request closes it. A commit added to one of
  Dependabot's pull requests names the pull request instead.
  Dependabot's own commits are exempt.

```text
feat(web): add the actor page

List every dub role an actor has a credit for, newest first, so the
page answers the question the graph raises.

refs: #12
```

## Pull requests

Push the branch and open a pull request against `main`. The template
asks for `Closes #<issue>` in the description, which closes the issue
when the pull request merges, and for what changed, why, and how it
was checked. Write the description as an issue is written, each
paragraph and list item on one line.

CI runs `pnpm check` on every push to the pull request. Merge once it
passes, with **Create a merge commit**, which keeps every commit and
its signature. GitHub's rebase merge re-creates the commits without
their signatures, and a squash merge folds them into one.

A ruleset on `main` enforces this
([ADR 0012](docs/decisions/0012-ruleset-on-main.md)): the only merge
method is a merge commit, the `check`, `commits`, `e2e`, `images`,
`migrations`, `storybook`, and `workflows` jobs pass on a branch that
is up to date with `main`, every review thread is resolved, and every
commit is signed. Set up
[commit signing](https://docs.github.com/en/authentication/managing-commit-signature-verification/signing-commits)
before you open a pull request: an unsigned commit blocks the merge.

## Releases

dubbddb releases at the end of each milestone
([ADR 0007](docs/decisions/0007-branches-and-releases.md)): 0.1.0 for
the walking skeleton, a new minor version for each milestone after it,
patch releases for fixes in between, and 1.0.0 at the public launch.
The API and the web app share the version, and the other packages stay
at 0.0.0
([ADR 0014](docs/decisions/0014-changesets-and-one-version.md)).

### Changesets

A pull request that changes the API or the web app adds a changeset, a
note of the change that goes into the app's changelog at the next
release:

```sh
pnpm changeset
```

Pick the app it changes, or both, and choose `patch`. Then write what
a reader of that app would notice: for the API, what its clients see;
for the web app, what its readers see. Changesets saves the note in
`.changeset/`, and the commit with the change includes it. A change
with nothing to note gets an empty changeset, from
`pnpm changeset --empty`. CI fails a pull request that changes either
app without one.

Changes to docs, CI, or the internal packages alone need no changeset.
If a reader would notice one anyway, write its changeset for the app
it reaches.

### Cutting a release

1. File an issue for the release, and branch
   `chore/<issue>-release-<version>` from `main`.
2. At the end of a milestone, add a changeset that bumps both apps
   `minor` and describes the milestone.
3. Run `pnpm changeset version`. It moves both apps to the new
   version, turns the changesets into entries in
   `apps/api/CHANGELOG.md` and `apps/web/CHANGELOG.md`, and deletes
   them. Then run `pnpm api:openapi`, since the OpenAPI document
   carries the version, and bring the roadmap, the README, and
   `SECURITY.md` up to date.
4. Title the pull request `chore(release): <version>`. CI skips the
   changeset check for that title, since the release has used the
   changesets up. Merge it once CI passes.
5. Tag the merge commit with a signed, annotated tag, and push the
   tag:

   ```sh
   git switch main
   git pull
   git tag --sign v<version> --message 'dubbddb <version>'
   git push origin v<version>
   ```

6. Take a dump of production's database, as
   [Production](docs/recipes/production.md#backups) shows. Then
   publish a GitHub Release for the tag, with the version's entries
   from both changelogs as its notes. Publishing it deploys
   production, and a failed deploy is tried again from the release's
   run in the Actions tab.

## License

By contributing to this repository, you agree that your contributions
are licensed under the [MIT License](LICENSE), the license of this
repository. Data contributed to the catalog through dubbddb's editor
is released under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) instead,
as [ADR 0015](docs/decisions/0015-contributed-data-under-cc0.md)
explains.
