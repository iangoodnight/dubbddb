import { glob, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { parseMessageFile, pseudoLocalizeMessages } from './pseudo-localize.ts';

// Writes the pseudo-locale's messages, en-XA.json, beside the English messages
// in every messages folder of the app. A test fails until each matches its
// English.
const indent = 2;
const root = path.join(import.meta.dirname, '..');
const englishFiles = glob('src/**/messages/en.json', { cwd: root });
for await (const english of englishFiles) {
  const source = path.join(root, english);
  const messages = parseMessageFile(
    JSON.parse(await readFile(source, 'utf-8')),
    english,
  );
  await writeFile(
    path.join(path.dirname(source), 'en-XA.json'),
    `${JSON.stringify(pseudoLocalizeMessages(messages), undefined, indent)}\n`,
  );
}
