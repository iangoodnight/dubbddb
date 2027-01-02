import { isRecord } from '@goodnight-dev/predicate';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const workspaceFile = new URL(
  '../../../../pnpm-workspace.yaml',
  import.meta.url,
);

/** The catalog in pnpm-workspace.yaml: each package's name and version. */
async function readCatalog(): Promise<Record<string, unknown>> {
  const workspace: unknown = parse(await readFile(workspaceFile, 'utf8'));
  const catalog = isRecord(workspace) ? workspace['catalog'] : undefined;
  return isRecord(catalog) ? catalog : {};
}

/** Each of `names`, with what `versionOf` gives for it. */
function versionsOf(
  names: readonly string[],
  versionOf: (name: string) => unknown,
): Record<string, unknown> {
  return Object.fromEntries(names.map((name) => [name, versionOf(name)]));
}

// pnpm-workspace.yaml lets any version in the same major satisfy the peers
// that these packages list on each other, so pnpm accepts versions that
// differ, and the packages can fail on them.
describe('the catalog', () => {
  it("keeps Storybook's packages on one version", async () => {
    const catalog = await readCatalog();
    const names = Object.keys(catalog).filter(
      (name) =>
        name === 'storybook' ||
        name === 'eslint-plugin-storybook' ||
        name.startsWith('@storybook/'),
    );
    const { storybook } = catalog;
    expect(storybook).toBeTypeOf('string');
    expect(versionsOf(names, (name) => catalog[name])).toStrictEqual(
      versionsOf(names, () => storybook),
    );
  });

  // By name, since @vitest/eslint-plugin has versions of its own.
  it("keeps Vitest's packages on one version", async () => {
    const catalog = await readCatalog();
    const names = [
      '@vitest/browser-playwright',
      '@vitest/coverage-v8',
      '@vitest/utils',
      'vitest',
    ];
    const { vitest } = catalog;
    expect(vitest).toBeTypeOf('string');
    expect(versionsOf(names, (name) => catalog[name])).toStrictEqual(
      versionsOf(names, () => vitest),
    );
  });
});
