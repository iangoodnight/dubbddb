# 0010. The web app's components come from Radix Themes

- Status: accepted
- Date: 2026-12-06

## Context

The web app needs buttons, menus, dialogs, tabs, form fields, tables,
and typography that look consistent, work from the keyboard, and make
sense to screen readers. Building those well is a project of its own,
while the work that sets dubbddb apart is the catalog and its graph.
Pages render on the server
([ADR 0009](0009-server-rendered-web-app.md)), so the styles have to
work without JavaScript, and every UI string comes from a message
([ADR 0006](0006-internationalization.md)).

React apps usually get these components from a library, in one of
three forms: finished, styled components installed like any
dependency; components copied into the project as source, as shadcn/ui
does; or unstyled primitives that the project styles itself.

## Decision

The web app's components come from Radix Themes, which styles the
Radix Primitives with one consistent design.

- **Theme:** a `Theme` at the root of the app sets the accent and gray
  colors, the radius, and the scaling for every component.
- **Styles:** the app imports Radix Themes' base tokens, the color
  scales it uses, the components, and the utilities, rather than the
  full stylesheet with every color.
- **Appearance:** light and dark follow the reader's system setting.
- **The app's own styles**, such as the graph's container, use the
  theme's CSS variables, so they follow its colors, spacing, and
  appearance.

## Considered alternatives

- **shadcn/ui.** Widely used in new React apps, built on headless
  primitives such as Radix's, and styled with Tailwind CSS. Its
  components are copied into the project, so any of them can change in
  any way, but they become project code: each one has to pass the
  workspace's lint rules and be kept up to date by hand, and the
  styling moves into utility classes in the markup.
- **Mantine.** A large library of styled components and hooks,
  released often, with right-to-left support and a script that sets
  the color scheme before the first paint. Much of it overlaps with
  what the app already has or plans, such as hooks and form handling,
  and its components build on primitives of its own, so leaving it
  later would mean replacing every component rather than restyling
  them.
- **Radix Primitives with hand-written styles.** Full control over the
  look, with the same accessible behavior, but the styles, states, and
  dark appearance of every component would be the project's to write
  and test.

## Consequences

- Components work from the keyboard and with screen readers without
  extra work, and their look stays consistent from page to page.
- Radix Themes releases rarely: 3.3.0, in January 2026, came eleven
  months after the release before it, and its repository has had no
  commits since April 2026. It depends on the `radix-ui` primitives
  through a version range, so their fixes arrive without a release of
  Radix Themes, but a bug in Radix Themes itself may need a local
  patch.
- The design is Radix's. The theme's colors, radius, and scaling cover
  most adjustments, and anything beyond them means overriding its CSS.
- Radix Themes switches between light and dark with a class on the
  page rather than a media query, so a page rendered on the server
  can't follow the system setting on its own. A small script in the
  document head sets the class before the first paint, and `useTheme`
  from `@goodnight-dev/react-hooks` follows later changes.
- The stylesheet is large: about 85 KB compressed in full, or about 60
  KB with one accent scale and one gray scale. It is plain CSS, loaded
  once and cached, with no styling work at runtime.
- The styles use physical left and right properties and have no
  right-to-left rules, so a right-to-left UI language would need
  overrides. English is the only planned UI language.
- Moving to shadcn/ui later would restyle components built on the same
  primitives, rather than replace their behavior.

## Links

- [Radix Themes](https://www.radix-ui.com/themes/docs/overview/getting-started)
- [Radix Themes: dark mode](https://www.radix-ui.com/themes/docs/theme/dark-mode)
- [Radix Themes: releases](https://www.radix-ui.com/themes/docs/overview/releases)
- [Radix Primitives](https://www.radix-ui.com/primitives)
- [ADR 0006](0006-internationalization.md): UI text comes from
  messages
- [ADR 0009](0009-server-rendered-web-app.md): pages render on the
  server
