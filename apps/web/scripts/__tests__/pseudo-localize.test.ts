import { describe, expect, it } from 'vitest';

import settings from '../../project.inlang/settings.json' with { type: 'json' };
import { m } from '../../src/lib/paraglide/messages.js';
import {
  parseMessageFile,
  pseudoLocalize,
  pseudoLocalizeMessages,
} from '../pseudo-localize.ts';

// Every message file of the app, by its path from this file.
const messageFiles = import.meta.glob<unknown>('../../src/**/messages/*.json', {
  eager: true,
  import: 'default',
});

// The folders that hold the app's messages, from the package's root.
const messageFolders = Object.keys(messageFiles)
  .filter((file) => file.endsWith('/en.json'))
  .map((file) =>
    file.replace(/^\.\.\/\.\.\/(?<folder>.+)\/en\.json$/v, '$<folder>'),
  );

function messagesIn(folder: string, locale: string) {
  const file = `../../${folder}/${locale}.json`;
  return parseMessageFile(messageFiles[file], file);
}

describe('pseudoLocalize', () => {
  it('accents every letter and doubles every vowel, in brackets', () => {
    expect(pseudoLocalize('Page not found')).toBe('[Þååĝéé ñööţ ƒööûûñð]');
  });

  it('keeps placeholders as they are', () => {
    expect(pseudoLocalize('Credits for {name}')).toBe(
      '[Çŕééðîîţš ƒööŕ {name}]',
    );
  });

  it('keeps digits and punctuation', () => {
    expect(pseudoLocalize('3 dubs, 2 roles!')).toBe('[3 ðûûƀš, 2 ŕööļééš!]');
  });
});

describe('pseudoLocalizeMessages', () => {
  it('pseudo-localizes each variant of a message', () => {
    const variants = [
      {
        declarations: ['input count', 'local countPlural = count: plural'],
        match: {
          'countPlural=one': 'One dub',
          'countPlural=other': '{count} dubs',
        },
        selectors: ['countPlural'],
      },
    ];
    expect(pseudoLocalizeMessages({ dubs: variants })).toStrictEqual({
      dubs: [
        {
          ...variants[0],
          match: {
            'countPlural=one': '[ÖÖñéé ðûûƀ]',
            'countPlural=other': '[{count} ðûûƀš]',
          },
        },
      ],
    });
  });

  it('accepts only a file of messages', () => {
    expect(() => parseMessageFile({ count: 1 }, 'count.json')).toThrow(
      "count.json is not a file of messages in inlang's format.",
    );
  });
});

describe('the message files', () => {
  it('each have a pseudo-locale file, which pnpm web:pseudo-locale writes', () => {
    for (const folder of messageFolders) {
      expect(messagesIn(folder, 'en-XA')).toStrictEqual(
        pseudoLocalizeMessages(messagesIn(folder, 'en')),
      );
    }
  });

  it('are all listed in the inlang project', () => {
    const listed = settings['plugin.inlang.messageFormat'].pathPattern.map(
      (pattern) =>
        pattern.replace(/^\.\/(?<folder>.+)\/\{locale\}\.json$/v, '$<folder>'),
    );
    expect(new Set(listed)).toStrictEqual(new Set(messageFolders));
  });

  it('are in the pseudo-locale while the tests run', () => {
    expect(m.notFoundTitle()).toBe(
      messagesIn('src/messages', 'en-XA')['notFoundTitle'],
    );
  });
});
