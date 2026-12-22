import { vi } from 'vitest';

/**
 * A system color scheme that a test controls. jsdom has no `matchMedia`, so
 * this stands in for it, and `change` switches the scheme the way a reader's
 * system setting would.
 */
export interface FakeColorScheme {
  change: (scheme: ColorScheme) => void;
}

type ColorScheme = 'dark' | 'light';

const darkQuery = '(prefers-color-scheme: dark)';

/**
 * Replaces `matchMedia` with one that reports `scheme` and the changes that
 * `change` makes. Vitest puts the original back before the next test
 * (`unstubGlobals` in vitest.config.ts).
 */
export function stubColorScheme(scheme: ColorScheme): FakeColorScheme {
  let current = scheme;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    addEventListener: (_type: 'change', listener: () => void) => {
      listeners.add(listener);
    },
    get matches() {
      return query === darkQuery && current === 'dark';
    },
    media: query,
    removeEventListener: (_type: 'change', listener: () => void) => {
      listeners.delete(listener);
    },
  }));
  return {
    change: (next) => {
      current = next;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}
