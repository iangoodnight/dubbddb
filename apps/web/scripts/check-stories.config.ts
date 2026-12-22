import type { Allowlist } from './story-coverage.ts';

/**
 * The components in src/components that go without a story, by path from the
 * web app's root, each with the reason it has none. `pnpm check` fails on any
 * other component that no story or MDX docs page imports (check-stories.ts),
 * and on an entry here whose component is gone or has a story, or that gives no
 * reason.
 */
export const withoutStories: Allowlist = {};
