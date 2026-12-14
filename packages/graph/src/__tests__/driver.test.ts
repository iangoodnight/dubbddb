import { afterAll, describe, expect, inject, it } from 'vitest';

import { createGraph, pingGraph } from '../driver.ts';

const graph = createGraph(inject('graphConnection'));

// Nothing listens on port 1.
const unreachable = createGraph({
  password: 'none',
  url: 'bolt://127.0.0.1:1',
  username: 'none',
});

afterAll(async () => {
  await Promise.all([graph.close(), unreachable.close()]);
});

describe('pingGraph', () => {
  it('answers when Neo4j does', async () => {
    await expect(pingGraph(graph)).resolves.toBeUndefined();
  });

  it("fails when Neo4j doesn't answer", async () => {
    await expect(pingGraph(unreachable)).rejects.toThrow('ECONNREFUSED');
  });
});
