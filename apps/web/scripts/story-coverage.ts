import ts from 'typescript';

/**
 * The components that go without a story, by path from the web app's root, each
 * with the reason it has none.
 */
export type Allowlist = Readonly<Record<string, string>>;

// Where the allowlist lives, from the web app's root.
const allowlistFile = 'scripts/check-stories.config.ts';

// An import by a path relative to the importing file.
const relativePath = /^\.{1,2}\//v;

/**
 * A message for each component that has no story and isn't on `allowlist`, and
 * for each entry on `allowlist` that has gone stale or gives no reason.
 *
 * `files` holds the app's TSX files and MDX docs pages under src, by path from
 * the app's root, with their text. A component is a TSX file in src/components
 * other than a story or anything in a __tests__ folder, and it has a story when
 * a story or a docs page imports it. An entry is stale when it names no
 * component, or when its component has a story.
 */
export function checkStoryCoverage(
  files: ReadonlyMap<string, string>,
  allowlist: Allowlist,
): string[] {
  const components = new Set(
    [...files.keys()].filter((file) => isComponent(file)),
  );
  const imported = new Set(
    [...files]
      .filter(([file]) => isStoryOrMdxPage(file))
      .flatMap(([file, text]) => importsOf(file, text)),
  );
  const missing = [...components]
    .filter(
      (component) =>
        !imported.has(component) && !Object.hasOwn(allowlist, component),
    )
    .toSorted((first, second) => first.localeCompare(second))
    .map(
      (component) =>
        `${component}: no story or MDX docs page imports this component. Add its stories in ${component.replace(/\.tsx$/v, '.stories.tsx')}, or list it in ${allowlistFile} with the reason it has none.`,
    );
  const stale = Object.entries(allowlist)
    .toSorted(([first], [second]) => first.localeCompare(second))
    .flatMap(([component, reason]) => {
      if (!components.has(component)) {
        return `${allowlistFile} lists ${component}, which isn't a component in src/components. Remove its entry.`;
      }
      if (imported.has(component)) {
        return `${allowlistFile} lists ${component}, which a story or MDX docs page imports now. Remove its entry.`;
      }
      if (reason.trim() === '') {
        return `${allowlistFile} lists ${component} without a reason. Give the reason it has no story.`;
      }
      return [];
    });
  return [...missing, ...stale];
}

// The files that `file` imports by relative paths, by path from the app's root.
// TypeScript's scanner reads the imports as the compiler does, so an import in a
// comment or a string doesn't count, and it reads an MDX page's imports too.
function importsOf(file: string, text: string): string[] {
  return ts
    .preProcessFile(text)
    .importedFiles.map(({ fileName }) => fileName)
    .filter((specifier) => relativePath.test(specifier))
    .map((specifier) => resolve(file, specifier));
}

function isComponent(file: string): boolean {
  return (
    file.startsWith('src/components/') &&
    file.endsWith('.tsx') &&
    !isStoryOrMdxPage(file) &&
    !file.split('/').includes('__tests__')
  );
}

function isStoryOrMdxPage(file: string): boolean {
  return file.endsWith('.stories.tsx') || file.endsWith('.mdx');
}

// The path of `specifier`, a relative import in `file`, from the app's root.
function resolve(file: string, specifier: string): string {
  const parts = file.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '..') {
      parts.pop();
    } else if (part !== '.') {
      parts.push(part);
    }
  }
  return parts.join('/');
}
