import { defineConfig } from '@inlang/paraglide-js';

// How Paraglide compiles the messages. The Vite plugin and `pnpm run messages`
// both read this file, so the dev server, the build, the type check, the lint,
// and the tests all see the same output.
export default defineConfig({
  emitTsDeclarations: true,
  outdir: './src/lib/paraglide',
  // A module for each message, which the bundler drops when nothing uses it.
  // Vite's default keeps the messages in virtual modules, which only Vite can
  // load.
  outputStructure: 'message-modules',
  // The reader's saved choice, then the browser's languages, then English
  // (ADR 0006). URLs carry no locale. The saved choice is read by a strategy
  // of the app's own (src/app/locale.ts), since Paraglide's cookie strategy
  // saves a locale for every reader at their first visit, chosen or not.
  strategy: ['custom-savedChoice', 'preferredLanguage', 'baseLocale'],
});
