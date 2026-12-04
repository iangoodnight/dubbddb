// Loads the fictional fixtures into the database at DATABASE_URL, after applying
// any pending migrations. Run it with `pnpm db:fixtures` from the repository
// root, which reads `.env`. It loads only into a database on this machine, and
// only into an empty catalog unless `--reset` asks it to replace what's there.
import { sql } from 'kysely';

import { catalogFixtures } from '../fixtures/catalog.ts';
import { loadFixtures } from '../fixtures/load.ts';
import { createDatabase } from '../src/database.ts';
import { migrateToLatest } from '../src/migrator.ts';

const localHosts = new Set(['127.0.0.1', '[::1]', 'localhost']);
const connectionString = process.env['DATABASE_URL'];
const isReset = process.argv.includes('--reset');

function fail(message: string): void {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

if (connectionString === undefined || connectionString === '') {
  fail(
    'DATABASE_URL is not set. Copy .env.example to .env, or set it in the environment.',
  );
} else if (localHosts.has(new URL(connectionString).hostname)) {
  const database = createDatabase(connectionString);
  try {
    await migrateToLatest(database);
    // Every other catalog table hangs off one of these four.
    const { rows } = await sql<{ is_empty: boolean }>`
      select not (
        exists (select from work)
        or exists (select from person)
        or exists (select from "character")
        or exists (select from source)
      ) as is_empty
    `.execute(database);
    if (isReset || rows[0]?.is_empty === true) {
      const counts = await database
        .transaction()
        .execute(async (transaction) => {
          await sql`
            truncate table credit_source, credit, source, person_alias, person,
              "character", production, work
          `.execute(transaction);
          return loadFixtures(transaction, catalogFixtures);
        });
      process.stdout.write(
        `Loaded ${String(counts.works)} works, ${String(counts.productions)} productions, ${String(counts.people)} people, ${String(counts.characters)} characters, ${String(counts.sources)} sources, and ${String(counts.credits)} credits.\n`,
      );
    } else {
      fail(
        "The catalog isn't empty. Run `pnpm db:fixtures --reset` to replace what's there.",
      );
    }
  } finally {
    await database.destroy();
  }
} else {
  fail(
    `Fixtures load only into a database on this machine, not ${new URL(connectionString).hostname}.`,
  );
}
