/**
 * Marks a Cypher query written as a template literal, and joins it as written.
 * `$name` stays a Cypher parameter instead of reading as a mistyped
 * interpolation, and `${...}` inserts only trusted fragments, such as node
 * labels from `nodeLabels`. Values from users always go in parameters, never in
 * the text.
 */
export function cypher(
  strings: TemplateStringsArray,
  ...fragments: readonly string[]
): string {
  return String.raw(strings, ...fragments);
}
