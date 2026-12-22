/**
 * Runs `step` on each of `items`, one at a time and in order: each call starts
 * once the one before it has finished, and the first that fails stops the rest.
 * It is for steps that must not overlap, such as migrations, rows that later
 * rows point to, statements in one transaction, and requests under a rate
 * limit, so each call site says that the order matters. Steps that can overlap
 * run together with `Promise.all` instead.
 */
export async function inOrder<Item>(
  items: Iterable<Item>,
  step: (item: Item) => Promise<void>,
): Promise<void> {
  for (const item of items) {
    // eslint-disable-next-line no-await-in-loop -- Running the steps one at a time, in order, is this function's purpose.
    await step(item);
  }
}
