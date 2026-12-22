/**
 * The implementations an isomorphic function is built from, of which the
 * browser gets the client's alone.
 */
interface IsomorphicBuilder {
  readonly server: (implementation: unknown) => {
    readonly client: <Implementation>(
      implementation: Implementation,
    ) => Implementation;
  };
}

/**
 * Stands in for `createIsomorphicFn` from `@tanstack/react-start` in the
 * stories, which build without TanStack Start's plugin (.storybook/main.ts).
 * The plugin builds an isomorphic function for the browser from its client
 * implementation alone, and so does this. Without it, the function would run
 * the server's implementation, in the browser.
 */
// eslint-disable-next-line unicorn/name-replacements -- A stand-in exports the name that Start's own module does.
export function createIsomorphicFn(): IsomorphicBuilder {
  return { server: () => ({ client: (implementation) => implementation }) };
}
