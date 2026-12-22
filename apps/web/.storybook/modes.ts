/**
 * A mode the stories run in: the theme and the locale that the toolbar gives
 * them.
 */
export interface StoryMode {
  readonly locale: 'en' | 'en-XA';
  readonly theme: 'dark' | 'light';
}

/**
 * The modes every story runs in: light mode in English, and dark mode in the
 * pseudo-locale. The story tests run each story in both (vitest.config.ts), so
 * axe checks contrast in both color schemes and the pseudo-locale shows any
 * text that isn't a message (ADR 0021), and Chromatic snapshots each story in
 * both (ADR 0022).
 */
export const storyModes: readonly StoryMode[] = [
  { locale: 'en', theme: 'light' },
  { locale: 'en-XA', theme: 'dark' },
];

/**
 * The name of `mode`, such as `light, en`, which names its project of story
 * tests and its snapshots in Chromatic.
 */
export function modeName({ locale, theme }: StoryMode): string {
  return `${theme}, ${locale}`;
}
