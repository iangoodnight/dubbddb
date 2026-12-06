import { writeFile } from 'node:fs/promises';

import english from '../messages/en.json' with { type: 'json' };
import { pseudoLocalizeMessages } from '../src/i18n/pseudo-locale.ts';

// Writes the pseudo-locale's messages, en-XA, from the English ones. A test
// fails until the file matches them.
const indent = 2;
await writeFile(
  new URL('../messages/en-XA.json', import.meta.url),
  `${JSON.stringify(pseudoLocalizeMessages(english), undefined, indent)}\n`,
);
