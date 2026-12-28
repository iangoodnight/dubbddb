import { describe, expect, it } from 'vitest';

import {
  accountPatchSchema,
  accountSchema,
  invitationTokenSchema,
  licenseAgreementSchema,
  publicNameSchema,
  roleChangeSchema,
  roleSchema,
  suspensionSchema,
} from '../account.ts';

describe('publicNameSchema', () => {
  it.each(['Ada', 'Ada Example', 'ada.example', 'A_d-a 2', '藤波空', 'Ádá'])(
    'accepts %j',
    (name) => {
      expect(publicNameSchema.safeParse(name).success).toBe(true);
    },
  );

  it.each([
    'A',
    'An example name that runs past the limit',
    ' Ada',
    'Ada ',
    'Ada  Example',
    'Ada..Example',
    'Ada!',
    '-Ada',
  ])('refuses %j', (name) => {
    expect(publicNameSchema.safeParse(name).success).toBe(false);
  });
});

describe('accountSchema', () => {
  it('reads an account before its license step, without a public name', () => {
    expect(
      accountSchema.parse({
        email: 'ada@dubbddb.test',
        id: '0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a1d',
        role: 'contributor',
      }),
    ).not.toHaveProperty('publicName');
  });
});

describe('licenseAgreementSchema', () => {
  it('takes the license in force, and nothing else', () => {
    expect(
      licenseAgreementSchema.safeParse({ license: 'CC0-1.0' }).success,
    ).toBe(true);
    expect(
      licenseAgreementSchema.safeParse({ license: 'CC-BY-4.0' }).success,
    ).toBe(false);
  });
});

describe('a request body', () => {
  it.each([
    ['accountPatchSchema', accountPatchSchema, { publicName: 'Ada Example' }],
    ['invitationTokenSchema', invitationTokenSchema, { token: 'a token' }],
    ['licenseAgreementSchema', licenseAgreementSchema, { license: 'CC0-1.0' }],
    ['roleChangeSchema', roleChangeSchema, { role: 'trusted' }],
    ['suspensionSchema', suspensionSchema, { reason: 'Unsourced credits.' }],
  ] as const)(
    'of %s has no member that the schema doesn’t define',
    (_name, schema, body) => {
      expect(schema.safeParse(body).success).toBe(true);
      expect(schema.safeParse({ ...body, unexpected: true }).success).toBe(
        false,
      );
    },
  );
});

describe('roleSchema', () => {
  it('lists the roles in order', () => {
    expect(roleSchema.options).toStrictEqual([
      'contributor',
      'trusted',
      'moderator',
      'admin',
    ]);
  });
});
