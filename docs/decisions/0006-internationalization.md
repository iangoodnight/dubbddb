# 0006. The web app is internationalized from the start, with Paraglide JS

- Status: accepted
- Date: 2026-12-04

## Context

dubbddb ships in English, and it may never get a second UI language.
Even so, adding internationalization later means reworking every
component that renders text, while building it in from the first
component costs little and keeps hardcoded text out from the start. It
is also a practice worth showing in a portfolio project.

Two kinds of text need different handling. UI text, such as labels,
buttons, and error messages, belongs to the app and gets translated.
Catalog content, such as people's names and the titles of works,
belongs to the data. A voice actor may have a name in Japanese script,
a romanization, and a stage name, and which one to show doesn't depend
on the UI language.

## Decision

- **Library:** Paraglide JS compiles the messages into typed functions
  through its Vite plugin. Components call them by name, so a missing
  key or a wrong parameter fails the type check, and the bundler drops
  messages nothing uses.
- **Messages:** UI text lives in `messages/en.json`, in inlang's
  message format, with variants for plurals. No UI string is assembled
  by concatenation.
- **Locales:** English is the only real locale. A generated
  pseudo-locale, `en-XA`, accents and lengthens every message so that
  hardcoded text, truncation, and concatenation stand out, and the
  unit and end-to-end tests run in it.
- **Lint:** `i18next/no-literal-string`, from eslint-plugin-i18next,
  fails on literal text in JSX, so new UI text has to go through a
  message.
- **Formatting:** dates, numbers, lists, relative times, and sorting
  go through the `Intl` APIs with the active locale, never through
  hand-written formats.
- **Negotiation:** the locale comes from the user's saved choice, then
  the browser's preferred languages, then English, using Paraglide's
  strategies. URLs carry no locale, so a shared link works in any
  language.
- **A locale-neutral API:** the API returns data, never UI text.
  Errors carry stable codes ([ADR 0005](0005-http-api-conventions.md))
  that the web app maps to messages, and dates are ISO 8601 strings
  that the web app formats.
- **Content language:** catalog names and titles carry their own
  language and script, independent of the UI language. The web app
  marks them up with `lang` attributes so screen readers and fonts
  handle each script correctly.

## Considered alternatives

- **English only, internationalized later if needed.** The cheapest
  start, but every component written in the meantime would need
  rework, and nothing would stop hardcoded text from spreading.
- **Lingui.** ICU MessageFormat, a built-in pseudo-locale, and an
  official lint rule for unlocalized strings. Messages stay in the JSX
  as plain text, so there are no keys to mistype, but nothing
  type-checks them either. Paraglide's compile-time checks fit the
  project's strictness better.
- **react-intl or i18next.** Both are widely used, but they type their
  message keys only through TypeScript module augmentation, and
  i18next uses its own message format.

## Consequences

- Every UI string needs a key and an entry in `messages/en.json`. That
  is more ceremony than writing text inline, and the lint rule
  enforces it.
- Renaming or removing a message is a type error everywhere it's used,
  so dead and mistyped messages can't ship.
- The compiled message module is generated code, and it has to exist
  before type checks and builds run.
- Paraglide's current major, 3.0, shipped in November 2026. The
  messages are plain JSON, so moving to another library later would be
  mechanical work.
- Messages use inlang's format rather than ICU, so a future
  translation workflow has to work with it, for example through
  inlang's Fink editor.
- Because the API never varies by language, each public response stays
  one cached copy per URL ([ADR 0005](0005-http-api-conventions.md)).

## Links

- [ADR 0004](0004-shared-zod-contracts.md): the error envelope and its
  codes
- [ADR 0005](0005-http-api-conventions.md): problem details and
  caching
- [Paraglide JS](https://paraglidejs.com/)
- [Paraglide JS: strategy](https://paraglidejs.com/strategy)
- [eslint-plugin-i18next](https://github.com/edvardchen/eslint-plugin-i18next)
