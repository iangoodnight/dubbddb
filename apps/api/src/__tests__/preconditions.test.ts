import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  checkPreconditions,
  entityTagOf,
  isNotModified,
  tagOfRead,
} from '../preconditions.ts';

/** The tag of what the tests' requests act on. */
const tag = '"current"';

/** What the tests' requests act on, which a `GET` answers with `tag`. */
const target = {
  exists: true,
  // eslint-disable-next-line @typescript-eslint/require-await -- A target reads its tag from the database, and this one has nothing to wait for.
  readTag: async () => tag,
};

/** What a write acts on when it isn't there yet, and no `GET` answers for it. */
const missing = { exists: false };

/** What a write acts on when it's there, and no `GET` answers for it. */
const untagged = { exists: true };

describe('If-Match', () => {
  it.each(['*', tag, `"other", ${tag}`, `"with,a,comma",${tag}`])(
    'lets a write through with %s',
    async (header) => {
      await expect(
        checkPreconditions({ headers: { 'if-match': header } }, target),
      ).resolves.toBeUndefined();
    },
  );

  it.each(['"other"', `W/${tag}`, '""', ''])(
    'refuses a write with %j',
    async (header) => {
      await expect(
        checkPreconditions({ headers: { 'if-match': header } }, target),
      ).rejects.toMatchObject({ code: 'precondition_failed' });
    },
  );

  it.each([
    { header: '*', target: missing },
    { header: tag, target: missing },
    { header: tag, target: untagged },
  ])(
    'refuses a write with $header on $target, which has no tag',
    async ({ header, target: untaggedTarget }) => {
      await expect(
        checkPreconditions({ headers: { 'if-match': header } }, untaggedTarget),
      ).rejects.toMatchObject({ code: 'precondition_failed' });
    },
  );
});

describe('If-None-Match', () => {
  it.each(['"other"', 'W/"other"', '""', ''])(
    'lets a write through with %j',
    async (header) => {
      await expect(
        checkPreconditions({ headers: { 'if-none-match': header } }, target),
      ).resolves.toBeUndefined();
    },
  );

  it.each(['*', tag, `W/${tag}`, `"other" , , W/${tag}`])(
    'refuses a write with %s',
    async (header) => {
      await expect(
        checkPreconditions({ headers: { 'if-none-match': header } }, target),
      ).rejects.toMatchObject({ code: 'precondition_failed' });
    },
  );

  it.each([
    { header: '*', target: missing },
    { header: tag, target: missing },
    { header: tag, target: untagged },
  ])(
    'lets a write through with $header on $target, which has no tag',
    async ({ header, target: untaggedTarget }) => {
      await expect(
        checkPreconditions(
          { headers: { 'if-none-match': header } },
          untaggedTarget,
        ),
      ).resolves.toBeUndefined();
    },
  );
});

describe('conditions', () => {
  it('both have to be true', async () => {
    await expect(
      checkPreconditions(
        { headers: { 'if-match': tag, 'if-none-match': tag } },
        target,
      ),
    ).rejects.toThrow(/^If-None-Match is false/v);
  });

  it('are left alone when a request sets none', async () => {
    await expect(
      checkPreconditions({ headers: {} }, missing),
    ).resolves.toBeUndefined();
  });

  it.each(
    ['If-Match', 'If-None-Match'].flatMap((name) =>
      [
        'current',
        '"current',
        'current"',
        "'current'",
        '"one" "two"',
        '"one";"two"',
        '"a space"',
        'w/"current"',
        'W/ "current"',
        'W/',
        `*, ${tag}`,
        '**',
      ].map((header) => ({ header, name })),
    ),
  )('are refused when they read $name: $header', async ({ header, name }) => {
    await expect(
      checkPreconditions({ headers: { [name.toLowerCase()]: header } }, target),
    ).rejects.toMatchObject({
      code: 'invalid_request',
      message: `${name} takes * or a list of entity tags, each in double quotes.`,
    });
  });
});

describe('isNotModified', () => {
  it.each(['*', tag, `W/${tag}`, `"other", ${tag}`])(
    'is true for a read whose If-None-Match is %s',
    (header) => {
      expect(isNotModified(header, tag)).toBe(true);
    },
  );

  it.each([undefined, '"other"', '', 'current', `junk ${tag}`])(
    'is false for a read whose If-None-Match is %s',
    (header) => {
      expect(isNotModified(header, tag)).toBe(false);
    },
  );
});

describe('entityTagOf', () => {
  it('gives the same tag to the same bytes, as text or not', async () => {
    const text = '{"name":"Wren Calloway"}';
    await expect(entityTagOf(text)).resolves.toBe(
      await entityTagOf(Buffer.from(text)),
    );
  });

  it('gives different bodies different tags', async () => {
    await expect(entityTagOf('{}')).resolves.not.toBe(await entityTagOf('[]'));
  });
});

describe('tagOfRead', () => {
  it('is the tag of what the app sends, which is what the schema names', async () => {
    const schema = z.object({ id: z.number() });
    const body = { id: 7, name: 'Wren Calloway' };
    await expect(tagOfRead({ url: '/' }, schema, body)).resolves.toBe(
      await entityTagOf('{"id":7}'),
    );
  });
});
