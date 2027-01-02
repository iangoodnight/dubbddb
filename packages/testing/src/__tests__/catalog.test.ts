import { isRecord } from '@goodnight-dev/predicate';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const workspaceFile = new URL(
  '../../../../pnpm-workspace.yaml',
  import.meta.url,
);

/** The catalog's entries whose package name `isMember` accepts. */
async function catalogVersions(
  isMember: (name: string) => boolean,
): Promise<Record<string, unknown>> {
  const workspace: unknown = parse(await readFile(workspaceFile, 'utf8'));
  const catalog = isRecord(workspace) ? workspace['catalog'] : undefined;
  return Object.fromEntries(
    Object.entries(isRecord(catalog) ? catalog : {}).filter(([name]) =>
      isMember(name),
    ),
  );
}

describe('the catalog', () => {
  // pnpm-workspace.yaml lets any Storybook 11 satisfy the `storybook` peer, so
  // pnpm accepts versions that differ, and Storybook can fail on them.
  it("keeps Storybook's packages on one version", async () => {
    const versions = await catalogVersions(
      (name) =>
        name === 'storybook' ||
        name === 'eslint-plugin-storybook' ||
        name.startsWith('@storybook/'),
    );
    const { storybook } = versions;
    expect(storybook).toBeTypeOf('string');
    expect(versions).toStrictEqual(
      Object.fromEntries(
        Object.keys(versions).map((name) => [name, storybook]),
      ),
    );
  });
});
