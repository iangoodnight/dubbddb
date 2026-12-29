import {
  accountListSchema,
  accountSchema,
  healthReportSchema,
  invitationListSchema,
  neighborhoodNodeSchema,
  neighborhoodSchema,
  newInvitationSchema,
  personSchema,
  publicNameSchema,
  roleSchema,
  sessionListSchema,
} from '@dubbddb/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ids, newerNode, newerValue } from '../../testing/fixtures.ts';
import { received } from '../received.ts';

const person = {
  kind: 'person',
  name: 'Wren Calloway',
  nameLanguage: 'en',
} as const;

describe('received', () => {
  it('reads a value that an enum lists, and any other as undefined', () => {
    const role = received(roleSchema);
    expect(role.parse('trusted')).toBe('trusted');
    expect(role.parse(newerValue)).toBeUndefined();
  });

  it('reads an object of a kind that a union lists, and any other as undefined', () => {
    const node = received(neighborhoodNodeSchema);
    const known = { attributes: person, key: ids.wren };
    expect(node.parse(known)).toStrictEqual(known);
    expect(node.parse(newerNode)).toStrictEqual({
      attributes: undefined,
      key: newerNode.key,
    });
  });

  it('reads a newer value inside an object of a kind that a union lists', () => {
    expect(
      received(neighborhoodNodeSchema).parse({
        attributes: { kind: 'credit', role: newerValue },
        key: ids.wrenAsJuniper,
      }),
    ).toStrictEqual({
      attributes: { kind: 'credit', role: undefined },
      key: ids.wrenAsJuniper,
    });
  });

  it.each([
    ['shorter than its limit', 'A'],
    ['longer than its limit', 'Ada Example of a Rather Long Public Name'],
    ['outside its pattern', "Ada O'Example"],
  ])('reads text %s', (_, name) => {
    expect(publicNameSchema.safeParse(name).success).toBe(false);
    expect(received(publicNameSchema).parse(name)).toBe(name);
  });

  it('reads a member that may be missing, whether it is or not', () => {
    const credit = received(z.object({ role: roleSchema.optional() }));
    expect(credit.parse({})).toStrictEqual({});
    expect(credit.parse({ role: 'admin' })).toStrictEqual({ role: 'admin' });
    expect(credit.parse({ role: newerValue })).toStrictEqual({
      role: undefined,
    });
  });

  it.each([
    ['an object that lacks a member', { attributes: person }],
    [
      'an object of a kind that lacks a member',
      { attributes: { kind: 'person', name: person.name }, key: ids.wren },
    ],
    [
      'an object that has no kind',
      { attributes: { name: person.name }, key: ids.wren },
    ],
    [
      'a kind that is a number',
      { attributes: { ...person, kind: 1 }, key: ids.wren },
    ],
    [
      'text that is a number',
      { attributes: { ...person, name: 1 }, key: ids.wren },
    ],
    [
      "an enum's value that is a number",
      { attributes: { kind: 'credit', role: 1 }, key: ids.wrenAsJuniper },
    ],
    ['an id in another format', { attributes: person, key: 'wren' }],
  ])('refuses %s', (_, node) => {
    expect(() => received(neighborhoodNodeSchema).parse(node)).toThrow(
      /Invalid (?:input: expected string|UUID)/v,
    );
  });

  it('refuses an object of a kind whose optional member is wrong', () => {
    const work = z.object({
      kind: z.literal('work'),
      note: z.string().optional(),
    });
    const credit = z.object({ kind: z.literal('credit'), role: roleSchema });
    const node = received(z.discriminatedUnion('kind', [work, credit]));
    expect(() => node.parse({ kind: 'work', note: 1 })).toThrow(
      'Invalid input: expected string',
    );
  });

  // An enum or a limit that stayed would fail a page on a newer value.
  it.each([
    ['an account', accountSchema],
    ['the accounts', accountListSchema],
    ["the API's health", healthReportSchema],
    ['a new invitation', newInvitationSchema],
    ['the invitations', invitationListSchema],
    ['a neighborhood', neighborhoodSchema],
    ['a person', personSchema],
    ["an account's sessions", sessionListSchema],
  ])('leaves no enum and no limit on text in %s', (_, schema) => {
    const json = z.toJSONSchema(received(schema), { io: 'input' });
    expect(JSON.stringify(json)).not.toMatch(
      /"(?:enum|maxLength|minLength)":/v,
    );
  });

  it("refuses a type of schema that it can't look into", () => {
    expect(() => received(z.record(z.string(), roleSchema))).toThrow(
      "received() can't read a schema of the type record yet.",
    );
  });
});
