import { describe, expect, it } from 'vitest';

import { composeImage } from '../src/compose.ts';

describe('composeImage', () => {
  it('reads the Postgres image, pinned to a digest', async () => {
    await expect(composeImage('postgres')).resolves.toMatch(
      /^postgres:\d+\.\d+-\w+@sha256:[\da-f]{64}$/v,
    );
  });
});
