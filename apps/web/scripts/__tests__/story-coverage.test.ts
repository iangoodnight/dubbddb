import { describe, expect, it } from 'vitest';

import { checkStoryCoverage } from '../story-coverage.ts';

const component = 'src/components/name-list.tsx';

const missingStory =
  'src/components/name-list.tsx: no story or MDX docs page imports this component. Add its stories in src/components/name-list.stories.tsx, or list it in scripts/check-stories.config.ts with the reason it has none.';

// The app's files under src, by path from its root, with their text: the
// component, and whatever else a test adds.
function appFiles(
  others: Readonly<Record<string, string>> = {},
): ReadonlyMap<string, string> {
  return new Map(Object.entries({ [component]: '', ...others }));
}

describe('checkStoryCoverage', () => {
  it('passes a component that a story imports', () => {
    const files = appFiles({
      'src/components/name-list.stories.tsx':
        "import { NameList } from './name-list.tsx';",
    });
    expect(checkStoryCoverage(files, {})).toStrictEqual([]);
  });

  it('passes a component that an MDX docs page imports', () => {
    const files = appFiles({
      'src/components/ui/names.mdx':
        "import { NameList } from '../name-list.tsx';\n\n# Names\n",
    });
    expect(checkStoryCoverage(files, {})).toStrictEqual([]);
  });

  it('fails a component that no story imports, and names both fixes', () => {
    expect(checkStoryCoverage(appFiles(), {})).toStrictEqual([missingStory]);
  });

  it('counts what a story imports, not what that renders', () => {
    const files = appFiles({
      'src/features/people/components/person-page.stories.tsx':
        "import { PersonPage } from './person-page.tsx';",
      'src/features/people/components/person-page.tsx':
        "import { NameList } from '../../../components/name-list.tsx';",
    });
    expect(checkStoryCoverage(files, {})).toStrictEqual([missingStory]);
  });

  it('skips an import in a comment or a string', () => {
    const files = appFiles({
      'src/components/name-list.stories.tsx': [
        "// import { NameList } from './name-list.tsx';",
        `const note = "import { NameList } from './name-list.tsx';";`,
      ].join('\n'),
    });
    expect(checkStoryCoverage(files, {})).toStrictEqual([missingStory]);
  });

  it('checks only components: not re-exports, tests, stories, docs pages, or features', () => {
    const files = new Map([
      ['src/components/__tests__/name-list.test.tsx', ''],
      ['src/components/ui/card.ts', "export { Card } from '@radix-ui/themes';"],
      ['src/components/ui/ui-kit.mdx', ''],
      ['src/components/ui/ui-kit.stories.tsx', ''],
      ['src/features/privacy/components/privacy-page.tsx', ''],
    ]);
    expect(checkStoryCoverage(files, {})).toStrictEqual([]);
  });

  it('passes a component that the allowlist gives a reason for', () => {
    expect(
      checkStoryCoverage(appFiles(), {
        [component]: "Its story would repeat the UI kit's.",
      }),
    ).toStrictEqual([]);
  });

  it('fails an entry in the allowlist that names no component', () => {
    expect(
      checkStoryCoverage(appFiles(), {
        [component]: 'A reason.',
        'src/components/gone.tsx': 'Gone.',
      }),
    ).toStrictEqual([
      "scripts/check-stories.config.ts lists src/components/gone.tsx, which isn't a component in src/components. Remove its entry.",
    ]);
  });

  it('fails an entry in the allowlist whose component a story imports', () => {
    const files = appFiles({
      'src/components/name-list.stories.tsx':
        "import { NameList } from './name-list.tsx';",
    });
    expect(
      checkStoryCoverage(files, { [component]: 'A reason.' }),
    ).toStrictEqual([
      'scripts/check-stories.config.ts lists src/components/name-list.tsx, which a story or MDX docs page imports now. Remove its entry.',
    ]);
  });

  it('fails an entry in the allowlist without a reason', () => {
    expect(checkStoryCoverage(appFiles(), { [component]: ' ' })).toStrictEqual([
      'scripts/check-stories.config.ts lists src/components/name-list.tsx without a reason. Give the reason it has no story.',
    ]);
  });
});
