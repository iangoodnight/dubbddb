import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

import { composeImage } from '../src/compose.ts';

const stagingNeo4j = new URL(
  '../../../infra/fly/staging/neo4j.toml',
  import.meta.url,
);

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

  // Dependabot updates the local stack's images. An update to Neo4j fails
  // here until staging's Fly config names the same image.
  it("reads the Neo4j image that staging's Fly config names", async () => {
    const config = await readFile(stagingNeo4j, 'utf8');
    const image = /^\s*image = '(?<image>[^']+)'$/mv.exec(config)?.groups?.[
      'image'
    ];
    await expect(composeImage('neo4j')).resolves.toBe(image);
  });
});
