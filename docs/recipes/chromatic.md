# Chromatic

Chromatic snapshots the web app's stories on every push to a branch,
compares each snapshot with the one last accepted, and publishes the
Storybook built from each branch
([ADR 0022](../decisions/0022-visual-tests-in-chromatic.md)). This
page covers setting it up, changing its token, and the free plan's
cap. [CONTRIBUTING](../../CONTRIBUTING.md#stories) covers reviewing
the changes it finds.

| What                    | Where                                                                      |
| ----------------------- | -------------------------------------------------------------------------- |
| The published Storybook | https://main--6b2829895b4a2fd6d6969d70.chromatic.com, built from `main`    |
| The workflow            | [`.github/workflows/chromatic.yml`](../../.github/workflows/chromatic.yml) |
| Its settings            | [`apps/web/chromatic.config.json`](../../apps/web/chromatic.config.json)   |
| The project token       | A secret of the `chromatic` environment, and a Dependabot secret           |

## Setting it up

Once, in this order.

1. Sign in to [Chromatic](https://www.chromatic.com) with GitHub, and
   create a project linked to this repository. Linking needs write
   access to the repository. Chromatic posts its commit statuses
   through the account that linked it, so its GitHub App isn't needed.
2. Copy the project token from the project's first page, which shows
   it in commands that install Chromatic's CLI with npm and publish a
   build. Skip them: the CLI comes from the lockfile, and the workflow
   publishes the first build. The project's other pages, **Manage**
   included, open once it has.
3. Create the `chromatic` environment on GitHub, open to every branch
   and with no protection rules, since every branch runs the workflow.
   Then add the token to it as a secret, and as a Dependabot secret,
   since runs that Dependabot starts get only Dependabot's secrets.
   `gh secret set` needs the environment to exist, and asks for the
   token each time, so it never appears on a command line:

   ```sh
   gh api --method PUT 'repos/{owner}/{repo}/environments/chromatic' \
     -F deployment_branch_policy=null
   gh secret set CHROMATIC_PROJECT_TOKEN --env chromatic
   gh secret set CHROMATIC_PROJECT_TOKEN --app dependabot
   ```

4. Push a branch. The first build snapshots the stories, and its
   snapshots become the baselines.
5. On the project's **Manage** page, check that the published
   Storybook is public, as a project linked to a public repository's
   should be. Public visibility shows only the published Storybook:
   the builds, the tests, and the settings stay private.

The project's app id, in the permalink section of its **Manage** page,
names its published Storybooks: the latest build of a branch is at
`https://<branch>--<app-id>.chromatic.com`.

## Changing the token

Reset the token under **Manage**, **Configure**, and set both secrets
again with the two `gh secret set` commands above.

## Snapshots

The free plan includes 5,000 snapshots a month, in Chrome. Each build
counts a snapshot of each story in each of the two modes, though
TurboSnap counts one it copies from the last build as a fifth. Once
the month's snapshots run out, Chromatic emails the account's owner
and pauses testing until the month turns. The **Billing** page shows
the month's use. The Starter plan, $179 a month, gives 35,000 and
lifts the cap.
