import { expect, waitFor } from 'storybook/test';

/**
 * How long, in milliseconds, a story waits for a graph to draw: its code loads
 * after the page's, and Sigma starts WebGL before it draws.
 */
const drawTimeout = 5_000;

/**
 * Waits until the graph in `canvasElement` has drawn, so that a story's test
 * covers the drawing, and nothing loads or draws after the story has ended.
 */
export async function graphDrawn(canvasElement: HTMLElement): Promise<void> {
  await waitFor(
    async () => {
      await expect(canvasElement.querySelector('canvas')).not.toBeNull();
    },
    { timeout: drawTimeout },
  );
}
