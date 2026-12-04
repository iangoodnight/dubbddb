import { describe, expect, it } from 'vitest';

import { composeImage } from '../src/compose.ts';

describe('composeImage', () => {
  it('reads the Postgres image, pinned to a digest', async () => {
    await expect(composeImage('postgres')).resolves.toMatch(
      /^postgres:\d+\.\d+-\w+@sha256:[\da-f]{64}$/v,
    );
  });

  it('reads the Neo4j image, pinned to a digest', async () => {
    await expect(composeImage('neo4j')).resolves.toMatch(
      /^neo4j:\d{4}\.\d{2}\.\d+-community-\w+@sha256:[\da-f]{64}$/v,
    );
  });
});
