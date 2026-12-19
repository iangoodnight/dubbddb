# Security policy

dubbddb is in early development. Its web app and API, backed by
Postgres and Neo4j, run in production at https://dubbddb.com, with an
empty catalog, and on staging with fictional data. Accounts for the
people who curate its data come with the curators' beta.

## Supported versions

dubbddb is pre-1.0, and only its latest release is supported. Fixes
land on `main` and ship in the next release.

## Reporting a vulnerability

Report a vulnerability privately through GitHub's [private
vulnerability reporting][pvr]: open the repository's **Security** tab
and choose **Report a vulnerability**. Don't open a public issue for a
security problem.

Include what you found, the steps to reproduce it, and the impact you
expect. Expect an acknowledgement within a few days. The fix lands on
`main` and credits you, unless you'd rather it didn't.

[pvr]:
  https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately
