// The reader's settings that pages follow: their system's color scheme, and
// whether they have asked for less motion. The app reads them here rather than
// from the library that provides them, so it is replaced here (ADR 0018).
export type { ThemePreference } from '@goodnight-dev/react-hooks';
export { usePrefersReducedMotion, useTheme } from '@goodnight-dev/react-hooks';
