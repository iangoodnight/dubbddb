# 0026. The stories and the end-to-end tests run in the Chromium that Playwright pins

- Status: accepted
- Date: 2026-12-22

## Context

Two suites test the web app in a browser, through Playwright: the
stories, each a test in Vitest's browser mode
([ADR 0021](0021-stories-in-storybook.md)), and the end-to-end tests,
in Playwright's own test runner, against the whole stack. Both have
run in Chrome. Each config gives Playwright `channel: 'chrome'`, which
launches the Google Chrome installed on the machine, on a developer's
computer and on GitHub's runners alike, so no browser is downloaded.

That Chrome is the developer's own, and it behaves as an installed
app:

- **On macOS, its launches can fail.** Chrome there runs from a copy
  of its app that it makes in a temporary folder as it starts, and a
  run of either suite starts several at once, in the background. On
  2026-12-21, and again on 2026-12-22, a Chrome that an end-to-end run
  had started died as it launched, because the copy it ran from lacked
  Chrome's framework. macOS showed its crash dialog, and a test failed
  for a reason that had nothing to do with the code.
- **It updates itself,** as it did on 2026-12-21, from 159.0.8154.108
  to 159.0.8154.113. A run tests in whatever Chrome the machine has
  that day, which can differ from CI's, and Turborepo, which caches
  the stories' results by their inputs, doesn't count it among them.

Each Playwright version pins a Chromium build, which it downloads into
a cache outside the repository: Chrome for Testing, and a headless
shell built from the same source, a plain executable that runs only
headless. Playwright 1.66.1 pins 161.0.8219.4 for both.

## Decision

- **Playwright's headless shell.** Both suites run headless, and
  neither config names a channel, so Playwright launches the shell
  that its version pins. The catalog keeps `@playwright/test`,
  `playwright`, and `playwright-core` at one version, so the suites
  share one build.
- **`pnpm browser:install`** downloads it, with
  `playwright install --only-shell chromium`: about 100 MB, once on
  each machine, and again when a Playwright update moves the build.
  Nothing runs it behind the scenes: neither `pnpm install` nor a test
  run downloads a browser.
- **CI restores the build from a cache,** keyed on the runner's OS and
  architecture and on Playwright's version, and then runs the same
  script, which downloads only what the cache lacks. The runner
  image's own Chrome needs the system libraries that the shell needs,
  so the jobs install none.
- **A headed run** of the end-to-end tests, with `--headed` or
  `--debug`, needs Playwright's full build, Chrome for Testing:
  `pnpm --filter @dubbddb/e2e exec playwright install chromium`
  downloads it, about 200 MB.

## Considered alternatives

- **The installed Chrome, as before.** Nothing to download, and Chrome
  as people run it, but with the failed launches above, and a browser
  that changes under the tests without a commit.
- **Chrome for Testing, in Chrome's new headless mode**
  (`channel: 'chromium'`). The closest to Chrome itself, but about
  twice the download, and on macOS an app bundle, as Chrome is, where
  the shell is a single executable.
- **Both builds on every machine.** Headed runs work at once, but each
  machine and CI downloads about 300 MB, most of it for a build that
  the test runs don't use.
- **An install inside each test command,** so that a first run fetches
  the build. Nothing to remember after a Playwright update, but a test
  run would download a browser unasked, and each install deletes from
  Playwright's cache, which every project on the machine shares, any
  build that no installed Playwright still uses.
- **A `postinstall` script.** `pnpm install` would download a browser
  behind the scenes, as lefthook's own script would install the git
  hooks, which the root `prepare` script does in the open instead.

## Consequences

- A machine runs `pnpm browser:install` once before either suite, and
  again after a Playwright update that moves the build. A run without
  the build fails with Playwright's message that the executable is
  missing, which suggests `npx playwright install`. That command
  fetches every browser Playwright supports, so the docs point to
  `pnpm browser:install` instead.
- The tests no longer need Chrome. Playwright's trace viewer and its
  UI mode open in Chrome for Testing when it's installed, or else in
  an installed Chrome or Edge.
- The tests run in Playwright's build, which is often newer than
  Chrome's stable release: 161 for Playwright 1.66.1, while the stable
  release was 159 when this was written. A new build reaches the tests
  through a Playwright update, in a pull request that runs them.
- CI downloads the build, about 130 MB on its Linux runners, once for
  each Playwright version, and restores it from GitHub's cache after
  that.
- On macOS, a run of either suite starts no Chrome.

## Links

- [#128](https://github.com/iangoodnight/dubbddb/issues/128): the
  issue this ADR was written under
- [ADR 0021](0021-stories-in-storybook.md): stories in Storybook,
  whose browser this ADR supersedes
- [Playwright: browsers](https://playwright.dev/docs/browsers)
- [Chrome for Testing](https://developer.chrome.com/docs/automation-and-testing/chrome-for-testing)
- [Chrome Headless Shell](https://developer.chrome.com/docs/automation-and-testing/headless-chrome-shell)
