import { describe, expect, it } from 'vitest';

import pseudo from '../messages/en-XA.json' with { type: 'json' };
import english from '../messages/en.json' with { type: 'json' };
import {
  pseudoLocalize,
  pseudoLocalizeMessages,
} from '../src/i18n/pseudo-locale.ts';
import { m } from '../src/paraglide/messages.js';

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

  it('matches the pseudo-locale file, which pnpm web:pseudo-locale writes', () => {
    expect(pseudo).toStrictEqual(pseudoLocalizeMessages(english));
  });

  it('is the locale the tests run in', () => {
    expect(m.notFoundTitle()).toBe(pseudo.notFoundTitle);
  });
});
