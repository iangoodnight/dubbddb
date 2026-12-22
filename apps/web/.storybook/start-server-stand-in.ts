/**
 * Stands in for `@tanstack/react-start/server` in the stories, which build
 * without TanStack Start's plugin (.storybook/main.ts). The plugin leaves the
 * server's code out of the app's build for the browser, and a story, which runs
 * in the browser, renders no request whose headers it could read.
 */
export function getRequestHeader(): never {
  throw new Error(
    'A story runs in the browser, where Start’s server code never runs.',
  );
}
