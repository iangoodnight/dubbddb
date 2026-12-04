// A small, invented catalog for local development. Every work, person,
// character, and source here is fictional; no real voice actor appears in
// fixtures or tests.
//
// It is shaped to exercise the model: one series has two English dubs, a film
// carries a character over from that series, casts overlap across works so the
// graph has paths, and each credit cites a source.
import type { Fixtures } from './load.ts';

const endCredits = 'Episode 1, end credits';

export const catalogFixtures = {
  characters: [
    { key: 'kaito', name: 'Kaito Arashi', name_language: 'ja-Latn' },
    { key: 'mira', name: 'Mira Solenne', name_language: 'en' },
    { key: 'hale', name: 'Professor Hale', name_language: 'en' },
    { key: 'vesper', name: 'Vesper', name_language: 'en' },
    { key: 'tobias', name: 'Tobias Gearwright', name_language: 'en' },
    { key: 'nell', name: 'Nell Cogsworth', name_language: 'en' },
    { key: 'announcer', name: 'Harbor Announcer', name_language: 'en' },
    { key: 'runner', name: 'Runner Seven', name_language: 'en' },
    { key: 'lune', name: 'Lune', name_language: 'en' },
  ],
  credits: [
    // Starfall Academy
    ...(
      [
        ['kaname', 'kaito', 'main'],
        ['hinata', 'mira', 'main'],
        ['sora', 'hale', 'supporting'],
      ] as const
    ).map(([person, character, role]) => ({
      character,
      person,
      production: 'starfall-ja',
      role,
      sources: [{ detail: endCredits, source: 'starfall-ja' }],
    })),
    ...(
      [
        ['wren', 'kaito', 'main'],
        ['juniper', 'mira', 'main'],
        ['desmond', 'hale', 'supporting'],
      ] as const
    ).map(([person, character, role]) => ({
      character,
      person,
      production: 'starfall-brightline',
      role,
      sources: [{ detail: endCredits, source: 'starfall-brightline' }],
    })),
    ...(
      [
        ['rowan', 'kaito', 'main'],
        ['tamsin', 'mira', 'main'],
        ['ellis', 'hale', 'supporting'],
      ] as const
    ).map(([person, character, role]) => ({
      character,
      person,
      production: 'starfall-northwind',
      role,
      sources: [{ detail: endCredits, source: 'starfall-northwind' }],
    })),

    // Starfall Academy: Eclipse, which brings Kaito back
    ...(
      [
        ['kaname', 'kaito', 'eclipse-ja'],
        ['yuzuha', 'vesper', 'eclipse-ja'],
        ['rowan', 'kaito', 'eclipse-northwind'],
        ['juniper', 'vesper', 'eclipse-northwind'],
      ] as const
    ).map(([person, character, production]) => ({
      character,
      person,
      production,
      role: 'main' as const,
      sources: [{ detail: 'Closing credits', source: 'eclipse' }],
    })),

    // Clockwork Harbor
    ...(
      [
        ['sora', 'tobias', 'clockwork-ja', 'main'],
        ['yuzuha', 'nell', 'clockwork-ja', 'main'],
        ['ellis', 'tobias', 'clockwork-brightline', 'main'],
        ['tamsin', 'nell', 'clockwork-brightline', 'supporting'],
        ['desmond', 'announcer', 'clockwork-brightline', 'background'],
      ] as const
    ).map(([person, character, production, role]) => ({
      character,
      person,
      production,
      role,
      sources: [{ detail: endCredits, source: 'clockwork' }],
    })),

    // Moonlit Relay, a game
    ...(
      [
        ['hinata', 'runner', 'moonlit-ja', 'main'],
        ['kaname', 'lune', 'moonlit-ja', 'supporting'],
        ['wren', 'runner', 'moonlit-en', 'main'],
      ] as const
    ).map(([person, character, production, role]) => ({
      character,
      person,
      production,
      role,
      sources: [{ detail: 'Staff roll', source: 'moonlit' }],
    })),
    {
      character: 'lune',
      credited_as: 'D. O. Ray',
      person: 'desmond',
      production: 'moonlit-en',
      role: 'supporting',
      sources: [{ detail: 'Staff roll', source: 'moonlit' }],
    },
  ],
  people: [
    { key: 'wren', name: 'Wren Calloway', name_language: 'en' },
    { key: 'rowan', name: 'Rowan Thistlewood', name_language: 'en' },
    { key: 'ellis', name: 'Ellis Marchbank', name_language: 'en' },
    { key: 'juniper', name: 'Juniper Ashgrove', name_language: 'en' },
    { key: 'tamsin', name: 'Tamsin Vale', name_language: 'en' },
    {
      aliases: [{ kind: 'stage', language: 'en', name: 'D. O. Ray' }],
      key: 'desmond',
      name: 'Desmond Okoro',
      name_language: 'en',
    },
    {
      aliases: [{ kind: 'native', language: 'ja', name: '月宮要' }],
      key: 'kaname',
      name: 'Kaname Tsukimiya',
      name_language: 'ja-Latn',
    },
    {
      aliases: [{ kind: 'native', language: 'ja', name: '天霧ひなた' }],
      key: 'hinata',
      name: 'Hinata Amagiri',
      name_language: 'ja-Latn',
    },
    {
      aliases: [
        { kind: 'native', language: 'ja', name: '藤波空' },
        { kind: 'romanized', language: 'ja-Latn', name: 'Sora Huzinami' },
      ],
      key: 'sora',
      name: 'Sora Fujinami',
      name_language: 'ja-Latn',
    },
    {
      aliases: [{ kind: 'native', language: 'ja', name: '水地柚葉' }],
      key: 'yuzuha',
      name: 'Yuzuha Mizuchi',
      name_language: 'ja-Latn',
    },
  ],
  sources: [
    {
      key: 'starfall-ja',
      title: 'Starfall Academy, Japanese broadcast, end credits',
    },
    {
      key: 'starfall-brightline',
      title: 'Starfall Academy, Brightline English dub, end credits',
      url: 'https://example.com/starfall-academy/brightline/credits',
    },
    {
      key: 'starfall-northwind',
      title: 'Starfall Academy, Northwind English dub, end credits',
      url: 'https://example.com/starfall-academy/northwind/credits',
    },
    { key: 'eclipse', title: 'Starfall Academy: Eclipse, closing credits' },
    {
      key: 'clockwork',
      title: 'Clockwork Harbor, end credits',
      url: 'https://example.com/clockwork-harbor/credits',
    },
    { key: 'moonlit', title: 'Moonlit Relay, in-game staff roll' },
  ],
  works: [
    {
      key: 'starfall',
      medium: 'anime',
      productions: [
        {
          is_original: true,
          key: 'starfall-ja',
          language: 'ja',
          name: 'Japanese original',
        },
        {
          key: 'starfall-brightline',
          language: 'en',
          name: 'Brightline English dub',
        },
        {
          key: 'starfall-northwind',
          language: 'en',
          name: 'Northwind English dub',
        },
      ],
      title: 'Starfall Academy',
      title_language: 'en',
    },
    {
      key: 'eclipse',
      medium: 'anime',
      productions: [
        {
          is_original: true,
          key: 'eclipse-ja',
          language: 'ja',
          name: 'Japanese original',
        },
        {
          key: 'eclipse-northwind',
          language: 'en',
          name: 'Northwind English dub',
        },
      ],
      title: 'Starfall Academy: Eclipse',
      title_language: 'en',
    },
    {
      key: 'clockwork',
      medium: 'anime',
      productions: [
        {
          is_original: true,
          key: 'clockwork-ja',
          language: 'ja',
          name: 'Japanese original',
        },
        {
          key: 'clockwork-brightline',
          language: 'en',
          name: 'Brightline English dub',
        },
      ],
      title: 'Clockwork Harbor',
      title_language: 'en',
    },
    {
      key: 'moonlit',
      medium: 'game',
      productions: [
        {
          is_original: true,
          key: 'moonlit-ja',
          language: 'ja',
          name: 'Japanese original',
        },
        { key: 'moonlit-en', language: 'en', name: 'English dub' },
      ],
      title: 'Moonlit Relay',
      title_language: 'en',
    },
  ],
} satisfies Fixtures;
