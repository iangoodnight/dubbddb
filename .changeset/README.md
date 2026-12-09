# Changesets

Each Markdown file here, apart from this one, is a changeset: a pull
request's note of what it changes in the API or the web app, for that
app's changelog. `pnpm changeset` writes one, and
[CONTRIBUTING](../CONTRIBUTING.md#releases) says when a pull request
needs one. A release runs `pnpm changeset version`, which turns the
changesets into changelog entries and deletes them.

`config.json` puts the API and the web app in one fixed group, so they
share a version, and ignores the internal packages, which stay at
0.0.0
([ADR 0014](../docs/decisions/0014-changesets-and-one-version.md)).
The packages are private, so `privatePackages` lets Changesets version
them, and Changesets' own tags are off: a release is tagged `vX.Y.Z`
by hand.
