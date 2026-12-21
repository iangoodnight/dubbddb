import { describe, expect, it } from 'vitest';

import type { Person } from '../person.ts';
import { personSchema } from '../person.ts';

const person: Person = {
  aliases: [
    { kind: 'native', language: 'ja', name: '藤波空' },
    { kind: 'romanized', language: 'ja-Latn', name: 'Sora Huzinami' },
  ],
  id: '0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a1d',
  name: 'Sora Fujinami',
  nameLanguage: 'ja-Latn',
};

describe('personSchema', () => {
  it('accepts a person with aliases', () => {
    expect(personSchema.parse(person)).toStrictEqual(person);
  });

  it('accepts a person without aliases', () => {
    const plain: Person = { ...person, aliases: [] };
    expect(personSchema.parse(plain)).toStrictEqual(plain);
  });

  it.each(['EN', 'en_US', 'ja-latn', 'english'])(
    'rejects %s, which the catalog would not store as a language tag',
    (nameLanguage) => {
      expect(personSchema.safeParse({ ...person, nameLanguage }).success).toBe(
        false,
      );
    },
  );

  it('accepts language tags with a script or a region', () => {
    for (const nameLanguage of ['en', 'ja-Latn', 'pt-BR', 'es-419']) {
      expect(personSchema.safeParse({ ...person, nameLanguage }).success).toBe(
        true,
      );
    }
  });

  it('rejects an empty name', () => {
    expect(personSchema.safeParse({ ...person, name: '' }).success).toBe(false);
  });

  it('rejects an id that is not a UUID', () => {
    expect(personSchema.safeParse({ ...person, id: '42' }).success).toBe(false);
  });
});
