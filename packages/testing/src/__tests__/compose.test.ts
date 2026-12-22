import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

import { composeImage } from '../compose.ts';

const flyNeo4j = {
  production: new URL(
    '../../../../infra/fly/production/neo4j.toml',
    import.meta.url,
  ),
  staging: new URL('../../../../infra/fly/staging/neo4j.toml', import.meta.url),
};

/** The image that the Fly config at `url` runs. */
async function flyImage(url: URL): Promise<string | undefined> {
  const config = await readFile(url, 'utf8');
  return /^[\t ]*image = '(?<image>[^']+)'$/mv.exec(config)?.groups?.['image'];
}

describe('composeImage', () => {
  it('reads the Postgres image, pinned to a digest', async () => {
    await expect(composeImage('postgres')).resolves.toMatch(
      /^postgres:\d+\.\d+-\w+@sha256:[\da-f]{64}$/v,
    );
  });

  it('reads the Mailpit image, pinned to a digest', async () => {
    await expect(composeImage('mailpit')).resolves.toMatch(
      /^axllent\/mailpit:v\d+\.\d+\.\d+@sha256:[\da-f]{64}$/v,
    );
  });

  it('reads the Neo4j image, pinned to a digest', async () => {
    await expect(composeImage('neo4j')).resolves.toMatch(
      /^neo4j:\d{4}\.\d{2}\.\d+-community-\w+@sha256:[\da-f]{64}$/v,
    );
  });

  // Dependabot updates the local stack's images. An update to Neo4j fails
  // here until staging's and production's Fly configs name the same image, by
  // its digest alone, since Fly rejects a tag and a digest together.
  it("reads the Neo4j image that staging's and production's Fly configs name", async () => {
    const [stackImage, staging, production] = await Promise.all([
      composeImage('neo4j'),
      flyImage(flyNeo4j.staging),
      flyImage(flyNeo4j.production),
    ]);
    const byDigest = stackImage.replace(/:[^:@]+@/v, '@');
    expect(staging).toBe(byDigest);
    expect(production).toBe(byDigest);
  });
});
