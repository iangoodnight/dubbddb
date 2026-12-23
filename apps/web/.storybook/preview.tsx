import '../src/styles/global.css';

import addonA11y from '@storybook/addon-a11y';
import addonDocs from '@storybook/addon-docs';
import { definePreview } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { Theme } from '../src/components/ui/theme.ts';
import {
  baseLocale,
  getTextDirection,
  isLocale,
  overwriteGetLocale,
} from '../src/lib/paraglide/runtime.js';

import { modeName, storyModes } from './modes.ts';

/**
 * The browser's own `matchMedia` and `Math.random`, which each story's
 * stand-ins replace until it ends.
 */
const browser = {
  matchMedia: globalThis.matchMedia.bind(globalThis),
  random: Math.random.bind(Math),
};

/**
 * The rules that axe checks each story against, by axe's tags: WCAG 2.0, 2.1,
 * and 2.2 at levels A and AA, and axe's best practices, as the end-to-end tests
 * check each page (e2e/test.ts). No axe rule checks one of WCAG 2.2's new level
 * A criteria, so axe has no `wcag22a` tag.
 */
const accessibilityTags = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
  'best-practice',
];

// A linear congruential generator's constants, from Numerical Recipes, and
// where it starts.
const randomMultiplier = 1_664_525;
const randomIncrement = 1_013_904_223;
const randomModulus = 4_294_967_296;
const randomSeed = 1;

/**
 * The browser's list for `query`, which says that it matches when `doesMatch`
 * is true, whatever the browser's own settings.
 */
function answering(query: string, doesMatch: boolean): MediaQueryList {
  return Object.defineProperty(browser.matchMedia(query), 'matches', {
    value: doesMatch,
  });
}

/** The theme that the toolbar gives the stories. */
function appearanceOf(
  globals: Readonly<Record<string, unknown>>,
): 'dark' | 'light' {
  return globals['theme'] === 'dark' ? 'dark' : 'light';
}

/**
 * What every story renders inside, as every page of the app does: a query
 * client that never retries, so a story of a request that fails shows the
 * failure at once, and a router with its history in memory, which links and
 * navigation need. Each story gets its own.
 */
function Providers({
  children,
}: {
  readonly children: ReactNode;
}): React.JSX.Element {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const [router] = useState(() =>
    createRouter({
      history: createMemoryHistory(),
      routeTree: createRootRoute(),
    }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <RouterContextProvider router={router}>{children}</RouterContextProvider>
    </QueryClientProvider>
  );
}

/**
 * A stand-in for `Math.random` that returns the same numbers, in the same
 * order, each time one is made, so the graph's nodes start, and settle, in the
 * same places in every run.
 */
function repeatingRandom(): () => number {
  let state = randomSeed;
  return () => {
    state = (state * randomMultiplier + randomIncrement) % randomModulus;
    return state / randomModulus;
  };
}

export default definePreview({
  addons: [addonA11y(), addonDocs()],
  // Before each story, and again whenever the toolbar changes, the reader's
  // settings, which the app reads from media queries, come from the preview
  // (ADR 0021): the color scheme is the toolbar's theme, which the graph's
  // colors follow too, and the reader asks for less motion, so the graph lays
  // itself out at once rather than move for two seconds. Math.random repeats
  // its numbers until the story ends.
  beforeEach: ({ globals }) => {
    const settings = new Map([
      ['(prefers-color-scheme: dark)', appearanceOf(globals) === 'dark'],
      ['(prefers-reduced-motion: reduce)', true],
    ]);
    // Storybook's spies call Math.random themselves, so a spy in its place
    // calls itself until the stack overflows. Plain functions stand in, and
    // the browser's own are put back.
    Object.defineProperty(globalThis, 'matchMedia', {
      configurable: true,
      value: (query: string) => {
        const doesMatch = settings.get(query);
        return doesMatch === undefined
          ? browser.matchMedia(query)
          : answering(query, doesMatch);
      },
      writable: true,
    });
    Math.random = repeatingRandom();
    return () => {
      Object.defineProperty(globalThis, 'matchMedia', {
        configurable: true,
        value: browser.matchMedia,
        writable: true,
      });
      Math.random = browser.random;
    };
  },
  // The first decorator sits innermost: each story renders inside the
  // providers, inside the theme, in the toolbar's locale.
  decorators: [
    (Story) => (
      <Providers>
        <Story />
      </Providers>
    ),
    // The app's theme (ADR 0010), in the toolbar's appearance. As the app's
    // outermost theme, it would fill the viewport, which suits a page; it
    // takes only its content's height instead, so a docs page shows each
    // story at its own size and a small component's story doesn't scroll.
    (Story, { globals }) => (
      <Theme
        accentColor="indigo"
        appearance={appearanceOf(globals)}
        grayColor="slate"
        style={{ minHeight: 'auto' }}
      >
        <Story />
      </Theme>
    ),
    // Messages render in the toolbar's locale, and the document says which,
    // as the app's own does.
    (Story, { globals }) => {
      const locale = isLocale(globals['locale'])
        ? globals['locale']
        : baseLocale;
      overwriteGetLocale(() => locale);
      document.documentElement.lang = locale;
      document.documentElement.dir = getTextDirection(locale);
      return <Story />;
    },
  ],
  globalTypes: {
    locale: {
      description: 'The locale of the messages',
      toolbar: {
        dynamicTitle: true,
        icon: 'globe',
        items: [
          { title: 'English', value: 'en' },
          { title: 'Pseudo-locale', value: 'en-XA' },
        ],
      },
    },
    theme: {
      description: 'The theme’s appearance',
      toolbar: {
        dynamicTitle: true,
        icon: 'mirror',
        items: [
          { title: 'Light', value: 'light' },
          { title: 'Dark', value: 'dark' },
        ],
      },
    },
  },
  initialGlobals: { locale: baseLocale, theme: 'light' },
  parameters: {
    // A violation that axe finds fails the story's test (ADR 0021).
    a11y: { options: { runOnly: accessibilityTags }, test: 'error' },
    // Chromatic snapshots each story in each of the modes that the story
    // tests run in (ADR 0022). A mode sets the toolbar's globals.
    chromatic: {
      modes: Object.fromEntries(
        storyModes.map((mode) => [modeName(mode), mode]),
      ),
    },
  },
  // Every component gets a docs page, made from its JSDoc and its stories.
  tags: ['autodocs'],
});
