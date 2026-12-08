# 0009. The web app renders its pages on the server, with TanStack Start

- Status: accepted
- Date: 2026-12-06

## Context

The web app is how most people will see the catalog: pages for people,
characters, works, and productions, a graph explorer, and paths
between people that readers share as links, with preview cards
wherever they're shared. All of its data comes from the API, which is
locale-neutral and lets CDNs cache its public reads
([ADR 0005](0005-http-api-conventions.md)).

A React app can run entirely in the browser, served as static files
that fetch their data once they load, or it can render each page on
the server first and then take over in the browser. The difference
matters to everything that reads the HTML without running scripts. A
fan-curated catalog grows by being found and shared: search engines
index server-rendered pages more reliably, and the link previews in
Discord, Slack, and social sites never run scripts, so an app that
builds its pages in the browser shows them an empty page with generic
metadata.

Part of the app can only run in a browser: Sigma draws the graph with
WebGL. Moving an app built for the browser to server rendering later
means reworking every component and data fetch that assumes a browser.

## Decision

The web app is built with TanStack Start, which is TanStack Router
with a server added, and it builds with Vite.

- **Rendering:** every route renders on the server by default. The
  first request for a page runs its loader and renders its HTML on the
  server, React then hydrates the page, and later navigation happens
  in the browser. Components that need the browser, such as the Sigma
  graph, render only after hydration. The text they present renders on
  the server as well: a neighborhood's credits arrive as a list that
  screen readers, crawlers, and link previews can read.
- **Routes:** routes are files under `src/routes`. Links, path
  parameters, search parameters, and loader data are type-checked, and
  search parameters are validated with Zod schemas, as the API's
  contracts are.
- **Data:** the API is the only source of data, and the web server
  never connects to a database. TanStack Query owns the fetched data:
  each query's key and fetch function are defined once and shared by
  the route's loader and its components. Every response is parsed with
  the schemas from `@dubbddb/contracts`
  ([ADR 0004](0004-shared-zod-contracts.md)). The server creates a
  query client for each request, so one reader's data never renders
  into another reader's page, and the browser takes over the server's
  cache instead of fetching the same data again.
- **Metadata:** each route sets its title, description, and Open Graph
  tags from its loader data, through the route's `head` option.
- **Caching:** public pages send `Cache-Control` headers that let a
  CDN cache their HTML, as the API's public reads do.
- **Not used yet:** server functions, since the API owns the data, and
  React Server Components, which are experimental in Start.

## Considered alternatives

- **A single-page app with TanStack Router.** Static files on any CDN,
  no server to run, and code that only ever runs in the browser. But
  crawlers and link previews would get an empty page, so the catalog's
  pages and preview cards would need prerendering or a separate
  rendering service, and moving to server rendering later would rework
  the components.
- **Next.js.** The most widely used React framework with server
  rendering. Its App Router makes React Server Components the default
  and layers its own data and caching conventions over them, and it
  builds with its own bundler rather than Vite, which the workspace
  already uses through Vitest. Here the data comes from a separate API
  with caching rules of its own, and TanStack Router's checked search
  parameters suit the explorer's shareable URLs.
- **React Router's framework mode.** The successor to Remix, with
  years of production use and forms that work without JavaScript. Its
  generated types cover each route's path parameters and loader data,
  but search parameters arrive as strings to parse by hand, and the
  explorer and its paths keep most of their state in them.

## Consequences

- Crawlers and link previews get each page's text and metadata, and
  preview cards start as a route's `head` tags.
- The web app is a server to deploy and monitor rather than a set of
  static files, so it needs a host that runs server code. Start
  reaches Vercel and plain Node servers through Nitro, whose version 3
  is still a release candidate, while Netlify and Cloudflare have
  plugins of their own. The staging deploy chooses the host.
- Components run in two places. Code that touches the browser, such as
  `window` or `localStorage`, has to wait for hydration, and HTML that
  differs between the server and the browser shows up as a hydration
  error.
- A page rendered on the server waits on the API, so the API's latency
  adds to the page's. Caching pages and the API's public reads keeps
  most requests off both servers.
- Locale negotiation ([ADR 0006](0006-internationalization.md)) runs
  on the server too, so the saved locale is a cookie that the server
  can read, and the browser's preference arrives in `Accept-Language`.
  While English is the only real locale, every cached page is in
  English, and a second UI language will need cached pages to vary by
  locale.
- Start's first stable release, 1.169, came out in October 2026, after
  a year as a release candidate, and it requires Vite 8, which the
  workspace already uses. It is younger than Next.js and React Router,
  with fewer answers and examples to draw on.

## Links

- [TanStack Start](https://tanstack.com/start/latest/docs/framework/react/overview)
- [TanStack Start: selective server-side rendering](https://tanstack.com/start/latest/docs/framework/react/guide/selective-ssr)
- [TanStack Start: TanStack Query](https://tanstack.com/start/latest/docs/framework/react/guide/tanstack-query)
- [TanStack Start: hosting](https://tanstack.com/start/latest/docs/framework/react/guide/hosting)
- [ADR 0004](0004-shared-zod-contracts.md): the schemas that parse
  every response
- [ADR 0005](0005-http-api-conventions.md): caching the API's public
  reads
- [ADR 0006](0006-internationalization.md): messages and locale
  negotiation
- [ADR 0013](0013-staging-on-fly.md): the host the web app runs on,
  which this ADR left to the staging deploy
