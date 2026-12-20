import { glob, readFile } from 'node:fs/promises';
import path from 'node:path';

import { withoutStories } from './check-stories.config.ts';
import { checkStoryCoverage } from './story-coverage.ts';

// Fails when a component in src/components has no story: when no story or MDX
// docs page imports it, and check-stories.config.ts doesn't give the reason it
// has none. An entry there fails too if its component is gone or has a story,
// or if it gives no reason. It prints a line for each problem, and `pnpm check`
// runs it.
const root = path.join(import.meta.dirname, '..');
const sources = glob(['src/**/*.mdx', 'src/**/*.tsx'], { cwd: root });
const files = new Map<string, string>();
for await (const file of sources) {
  files.set(file, await readFile(path.join(root, file), 'utf-8'));
}
const problems = checkStoryCoverage(files, withoutStories);
for (const problem of problems) {
  process.stderr.write(`${problem}\n`);
}
if (problems.length > 0) {
  process.exitCode = 1;
}
