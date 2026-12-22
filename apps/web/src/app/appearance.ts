import { useEffect } from 'react';

import { useTheme } from '../lib/preferences/preferences.ts';

/**
 * Sets the page's appearance class from the system's color scheme. Radix Themes
 * switches between light and dark with this class rather than a media query
 * (ADR 0010).
 *
 * The function runs as an inline script too, so it uses nothing from outside
 * itself.
 */
export function applySystemAppearance(): void {
  const isDark = globalThis.matchMedia('(prefers-color-scheme: dark)').matches;
  const { classList } = document.documentElement;
  classList.toggle('dark', isDark);
  classList.toggle('light', !isDark);
}

/**
 * The script that applies the system's appearance in the document head, before
 * the first paint. The server renders the page without knowing the reader's
 * color scheme.
 */
export const appearanceScript = `(${applySystemAppearance.toString()})();`;

/**
 * Applies the system's appearance again whenever the reader changes it, once
 * the page has hydrated.
 */
export function useSystemAppearance(): void {
  // The system's color scheme, which changes when the reader changes it.
  const { theme } = useTheme();
  useEffect(() => {
    applySystemAppearance();
  }, [theme]);
}
