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
  // here until staging's Fly config names the same image, by its digest
  // alone, since Fly rejects a tag and a digest together.
  it("reads the Neo4j image that staging's Fly config names", async () => {
    const config = await readFile(stagingNeo4j, 'utf8');
    const image = /^\s*image = '(?<image>[^']+)'$/mv.exec(config)?.groups?.[
      'image'
    ];
    const stackImage = await composeImage('neo4j');
    expect(image).toBe(stackImage.replace(/:[^@]+@/v, '@'));
  });
});
