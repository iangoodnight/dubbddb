import { afterAll, describe, expect, inject, it } from 'vitest';

import { createDatabase } from '../../src/database.ts';
import {
  checkDeferredConstraints,
  rolledBack,
} from '../../src/testing/transactions.ts';
import { catalogFixtures } from '../catalog.ts';
import type { Fixtures } from '../load.ts';
import { loadFixtures } from '../load.ts';

const database = createDatabase(inject('databaseUrl'));
const fixtures: Fixtures = catalogFixtures;

afterAll(async () => {
  await database.destroy();
});

describe('loadFixtures', () => {
  it('loads the catalog fixtures within every constraint', async () => {
    await rolledBack(database, async (transaction) => {
      const counts = await loadFixtures(transaction, fixtures);
      await checkDeferredConstraints(transaction);
      const { count } = await transaction
        .selectFrom('credit')
        .select(({ fn }) => fn.countAll<string>().as('count'))
        .executeTakeFirstOrThrow();
      expect(Number(count)).toBe(counts.credits);
    });
  });

  it('rejects a reference to an unknown key', async () => {
    await rolledBack(database, async (transaction) => {
      await expect(
        loadFixtures(transaction, {
          ...fixtures,
          credits: [
            {
              character: 'nobody',
              person: 'wren',
              production: 'moonlit-en',
              role: 'main',
              sources: [{ source: 'moonlit' }],
            },
          ],
        }),
      ).rejects.toThrow(/unknown character: nobody/v);
    });
  });
});

describe('catalogFixtures', () => {
  const workOfProduction = new Map(
    fixtures.works.flatMap((work) =>
      work.productions.map((production) => [production.key, work.key]),
    ),
  );

  it('includes a work with two dubs in the same language', () => {
    const dubLanguages = fixtures.works.map((work) =>
      work.productions
        .filter((production) => !(production.isOriginal ?? false))
        .map((production) => production.language),
    );
    expect(
      dubLanguages.some(
        (languages) => new Set(languages).size < languages.length,
      ),
    ).toBe(true);
  });

  it('includes a character credited in more than one work', () => {
    const creditsByCharacter = Map.groupBy(
      fixtures.credits,
      (credit) => credit.character,
    );
    const hasRecurringCharacter = creditsByCharacter
      .values()
      .some(
        (credits) =>
          new Set(
            credits.map((credit) => workOfProduction.get(credit.production)),
          ).size > 1,
      );
    expect(hasRecurringCharacter).toBe(true);
  });

  it('credits every person at least once', () => {
    const credited = new Set(fixtures.credits.map((credit) => credit.person));
    expect(
      fixtures.people
        .filter((person) => !credited.has(person.key))
        .map((person) => person.key),
    ).toStrictEqual([]);
  });
});
