# 0021. Stories in Storybook build and test the web app's components

- Status: accepted, its browser superseded by
  [0026](0026-browser-tests-in-playwrights-chromium.md)
- Date: 2026-12-18

## Context

The curators' beta brings the web app's first forms: signing in and
signing up ([#48](https://github.com/iangoodnight/dubbddb/issues/48)),
then the editor's forms and the pickers that search the catalog as a
curator types
([#52](https://github.com/iangoodnight/dubbddb/issues/52)). Their
states, such as a field's error, a pending submit, an empty or a long
list of results, and text in each locale, are hard to reach in the
running app, and easy to break without anyone noticing.

The web app's tests cover two layers. Unit tests render components in
jsdom, which computes no layout and applies only part of CSS, so the
size of an element, whether it overflows, and where focus goes are not
what a browser shows. The end-to-end tests run in Chrome and check
each page they visit with axe, but they reach a state only by clicking
through the whole stack to it. Nothing renders one component, in one
state, in a real browser.

Storybook renders each state of a component as a story. Its Vitest
addon, in Storybook 11, runs every story as a test in Vitest's browser
mode, with axe, and Storybook builds a site that shows every story and
documents each component from its JSDoc.

## Decision

### Storybook, for three jobs

The web app adopts Storybook 11, with its React and Vite framework,
for these jobs, in this order:

1. **A test harness.** Every story is a test.
2. **A catalog of states.** A story is a named state of one piece of
   UI, which anyone can open without clicking through the app to reach
   it.
3. **Documentation.** A page for each component, built from its JSDoc
   and its stories, and pages in MDX for what a table of props can't
   say.

### What gets a story

The unit is a state worth seeing or guarding, not a component.

- **Each component in `src/components`** gets a story for each of its
  variants and states.
- **A feature's component** gets stories when it has more than one
  state or takes input: forms, dialogs, pickers, and the graph and its
  controls.
- **None** for a route, a loader, a provider, or a hook, which unit
  tests and the end-to-end tests cover, or for a file that only
  re-exports the UI kit's components. One MDX page shows the kit's
  components the way the app uses them.
- **A story shows one state** and is named for it, as in `Empty`,
  `Loading`, or `WithFieldErrors`. The first story in a file is the
  component's usual use.

### Where stories sit

- **Beside their component:** `name-list.stories.tsx` sits next to
  `name-list.tsx`, as Storybook lays them out. A story is the
  component's documentation as well as its test: the first story is
  the example of its use that a reader finds next to the code, and
  Storybook's tools write and look for stories there. Tests stay in
  `__tests__` folders
  ([ADR 0018](0018-tests-beside-code-and-libraries-behind-seams.md)).
- **Story files count as tests** everywhere else: only they, tests,
  and `src/testing` import the tools that run tests, and the coverage
  and the images leave them out, as they leave out tests.
- **`.storybook`,** beside `src`, holds Storybook's configuration and
  the setup every story shares.

### Stories are tests

- **Every story runs as a test** in Chrome, through Playwright, in
  Vitest's browser mode, with Storybook's Vitest addon. A story fails
  on an error while it renders, a failed play function, an
  accessibility violation, or anything written to `console.error` or
  `console.warn`, as a unit test does.
- **Accessibility:** Storybook's accessibility addon runs axe on each
  story with the end-to-end tests' rules: WCAG 2.2 at levels A and AA,
  and axe's best practices. A violation fails the story. A story that
  can't pass yet sets `a11y.test` to `'todo'` and links its issue; a
  story that shows a misuse on purpose sets it to `'off'`. Rules about
  a whole page, such as content outside any landmark, stay with the
  end-to-end tests.
- **Twice:** each story runs in light mode and English, and in dark
  mode and the pseudo-locale
  ([ADR 0006](0006-internationalization.md)), so axe checks contrast
  in both color schemes and the pseudo-locale shows text that isn't
  translated.
- **Coverage:** the stories' runs don't count toward the coverage
  thresholds, which stay the unit tests'.

### Which test covers what

Each behavior is tested once, by the cheapest test that sees it as a
reader would:

- **Unit tests** cover logic with many cases: utilities, hooks,
  schemas, and the API client. Logic like that moves out of the
  component, rather than being driven through its UI case by case.
- **Stories** cover one component in a browser: what it renders, its
  layout, focus, and keyboard, and axe. A behavior that depends on
  them is tested in a play function, written for what matters, such as
  validation, a pending submit, focus, or a path through by keyboard,
  rather than for every story.
- **The end-to-end tests** cover journeys across pages: routing, the
  server's rendering, cookies, and the API and databases behind it.
  They test a journey's usual path and its critical failure, and leave
  each field's error and each empty state to the stories.

### Writing stories

- **CSF 4:** a file makes its meta with `preview.meta()` and its
  stories with `meta.story()`, typed from the component.
- **JSDoc** on each component and each of its props, which the
  component's page and Storybook's controls show.
- **Providers once:** `.storybook/preview.tsx` wraps every story in
  what the app wraps every page in: Radix Themes' theme, a router with
  its history in memory, a query client that doesn't retry, and the
  locale. The toolbar switches the theme between light and dark and
  the locale between English and the pseudo-locale. A story never
  builds its own; a feature that needs a context of its own adds it in
  its stories' meta.
- **Mocks at the network:** a story whose component calls the API gets
  its answer from Mock Service Worker in the browser, through the
  app's own API client, typed against `@dubbddb/contracts`, starting
  with the first such story.
- **Stand-ins set once, in the preview,** and only for what neither
  props nor the network reach, such as the reader's settings, the
  clock, and random values. The reader's settings, which the app reads
  from the browser's media queries, give the toolbar's theme as the
  reader's color scheme and ask for less motion, so the graph follows
  the toolbar and is laid out at once, as for a reader who has asked
  for that. `Math.random` repeats its numbers, so the graph's nodes
  land in the same places each time.

### Checks

- **eslint-plugin-storybook's recommended rules,** with the rules of
  hooks turned back on for story files, which the preset turns off: a
  story whose render needs a hook renders a component of its own.
- **The CI job `storybook`** runs the stories and builds Storybook,
  since the build can break while the tests pass. It is a required
  check on `main` ([ADR 0012](0012-ruleset-on-main.md)).

## Considered alternatives

- **Component tests in jsdom alone,** as before. They are fast, but
  blind to layout and color, so axe can't check contrast, and nothing
  shows the states to anyone.
- **Vitest's browser mode without Storybook.** Component tests in a
  real browser, but each state is written as a test's setup, which
  nobody can open and look at, and nothing documents the components.
- **Playwright's component tests.** Still experimental, and a second
  runner beside Vitest, with no catalog either.
- **Storybook's test runner,** which runs the stories through Jest and
  Playwright against a running Storybook. It needs a server started
  first and is slower, and Storybook's Vitest addon has replaced it.
- **Stories in the `__tests__` folders,** with the tests. ADR 0018
  would hold as written, but against Storybook's own layout and tools,
  with the MDX pages in a test folder.
- **Mock Service Worker through msw-storybook-addon,** as Storybook's
  docs show. Its latest release, 3.0.4, supports only Mock Service
  Worker 2, and the web app's tests use 3.

## Consequences

- A new component, or a new state of one, comes with its story, and a
  form's states can be built before the page that uses it exists.
- The stories need Chrome, as the end-to-end tests do, and CI gains a
  job.
- Storybook builds the stories with the Vite settings of the web app's
  Vitest config, with React's plugin alone, since TanStack Start's
  plugin builds a server and a client of its own. Stories therefore
  don't go through the React Compiler, as the unit tests don't, and
  stand-ins take the place of Start's modules as its plugin would
  build them for the browser: an isomorphic function is its client
  implementation, and the server's code stays out.
- Component folders hold stories beside their code, and the lint, the
  coverage, and `.dockerignore` each name story files beside
  `__tests__`.
- Visual tests of the stories, and a published Storybook, come with
  Chromatic
  ([#71](https://github.com/iangoodnight/dubbddb/issues/71)), and a
  check that each shared component has a story with
  [#70](https://github.com/iangoodnight/dubbddb/issues/70).

## Links

- [#69](https://github.com/iangoodnight/dubbddb/issues/69): Storybook
  for the web app
- [ADR 0018](0018-tests-beside-code-and-libraries-behind-seams.md):
  where tests and outside libraries go
- [ADR 0006](0006-internationalization.md): the pseudo-locale
- [ADR 0010](0010-radix-themes.md): Radix Themes
- [Storybook: the Vitest addon](https://storybook.js.org/docs/writing-tests/integrations/vitest-addon)
- [Storybook: accessibility tests](https://storybook.js.org/docs/writing-tests/accessibility-testing)
- [Storybook: the Component Story Format](https://storybook.js.org/docs/writing-stories/csf/api)
