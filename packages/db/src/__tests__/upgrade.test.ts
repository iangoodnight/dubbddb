import { runMigrations } from 'graphile-worker';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import {
  DEFAULT_MIGRATION_LOCK_TABLE,
  DEFAULT_MIGRATION_TABLE,
} from 'kysely/migration';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { catalogFixtures } from '../../fixtures/catalog.ts';
import { loadFixtures } from '../../fixtures/load.ts';
import type { Database } from '../database.ts';
import { createDatabase } from '../database.ts';
import { inOrder } from '../in-order.ts';
import { createMigrator, migrate } from '../migrator.ts';
import { rolledBack } from '../testing/transactions.ts';

/** A row as Postgres converts it to JSON, keyed by column name. */
type Row = Readonly<Record<string, unknown>>;

/**
 * The catalog's tables, each with the columns of its primary key. The
 * migrator's own tables aren't part of the catalog.
 */
async function catalogTables(
  database: Kysely<Database>,
): Promise<{ key: string[]; name: string }[]> {
  const { rows } = await sql<{ key: string[]; name: string }>`
    select table_name::text as name, array(
      select column_name::text
      from information_schema.table_constraints
      join information_schema.key_column_usage
        using (constraint_schema, constraint_name, table_schema, table_name)
      where constraint_type = 'PRIMARY KEY'
        and table_schema = tables.table_schema
        and table_name = tables.table_name
      order by ordinal_position
    ) as key
    from information_schema.tables
    where table_schema = 'public'
      and table_type = 'BASE TABLE'
      and table_name not in (${DEFAULT_MIGRATION_TABLE}, ${DEFAULT_MIGRATION_LOCK_TABLE})
    order by table_name
  `.execute(database);
  return rows;
}

/**
 * Inserts `rows` into the catalog tables that `database` has, in the columns
 * that each table has, and drops the rest. While session_replication_role is
 * `replica`, Postgres fires no triggers, as when it applies replicated rows:
 * the rows go in without foreign key checks, in any table order, and queue no
 * jobs.
 */
async function insertRows(
  database: Kysely<Database>,
  rows: Readonly<Record<string, readonly Row[]>>,
): Promise<void> {
  await database.transaction().execute(async (transaction) => {
    await sql`set local session_replication_role = replica`.execute(
      transaction,
    );
    const tables = await catalogTables(transaction);
    // A transaction runs one statement at a time, whatever the table order.
    await inOrder(tables, async ({ name }) => {
      const table = sql.table(name);
      await sql`
        insert into ${table}
        select * from jsonb_populate_recordset(
          null::${table},
          ${JSON.stringify(rows[name] ?? [])}::jsonb
        )
      `.execute(transaction);
    });
  });
}

/** Every row of every catalog table, by table name, in primary key order. */
async function readRows(
  database: Kysely<Database>,
): Promise<Record<string, Row[]>> {
  // The camelCase plugin would rename the keys inside each row's JSON.
  const postgres = database.withoutPlugins();
  const tables = await catalogTables(postgres);
  const entries = await Promise.all(
    tables.map(async ({ key, name }) => {
      if (key.length === 0) {
        throw new Error(`The ${name} table has no primary key to sort by.`);
      }
      const table = sql.table(name);
      const { rows } = await sql<{ row: Row }>`
        select to_jsonb(${table}) as row from ${table}
        order by ${sql.join(key.map((column) => sql.ref(column)))}
      `.execute(postgres);
      return [name, rows.map(({ row }) => row)] as const;
    }),
  );
  return Object.fromEntries(entries);
}

// The shared database, which global-setup.ts migrated to the newest schema.
const shared = createDatabase(inject('databaseUrl'));

// The fixtures as the newest schema stores them, from a load that rolls back.
const fixtureRows = await rolledBack(shared, async (transaction) => {
  await loadFixtures(transaction, catalogFixtures);
  return await readRows(transaction);
});

// The upgrade gets a database of its own on the same server.
const upgradeName = 'upgrade';
const upgradeUrl = new URL(inject('databaseUrl'));
upgradeUrl.pathname = `/${upgradeName}`;
await sql`create database ${sql.id(upgradeName)}`.execute(shared);
const upgradeDatabase = createDatabase(upgradeUrl.href);

// Postgres waits a few seconds for closing connections to end before it drops
// a database, and fails if one is still open.
afterAll(async () => {
  await upgradeDatabase.destroy();
  await sql`drop database ${sql.id(upgradeName)}`.execute(shared);
  await shared.destroy();
});

// The database as `migrate` left it while the migration before the newest was
// the newest: the job queue's schema, then the catalog migrations up to that
// one.
const migrator = createMigrator(upgradeDatabase);
const migrations = await migrator.getMigrations();
const [newest, previous] = migrations.toReversed();
if (newest === undefined || previous === undefined) {
  throw new Error('An upgrade takes at least two migrations.');
}
await runMigrations({ connectionString: upgradeUrl.href });
const { error } = await migrator.migrateTo(previous.name);
if (error !== undefined) {
  throw new Error(`Migrating to ${previous.name} failed.`, { cause: error });
}

// The rows that are there when the upgrade runs: the fixtures, in the tables
// and columns that the previous migration has.
await insertRows(upgradeDatabase, fixtureRows);
const before = await readRows(upgradeDatabase);

// The upgrade, as a deploy runs it.
const applied = await migrate(upgradeUrl.href);
const after = await readRows(upgradeDatabase);

describe('upgrading a database that holds the fixtures', () => {
  it('applies the newest migration', () => {
    expect(applied).toStrictEqual([
      { direction: 'Up', migrationName: newest.name, status: 'Success' },
    ]);
  });

  // A column that the upgrade adds doesn't fail this, but a changed value or
  // an added or removed row does. A migration that changes existing rows on
  // purpose updates this test to expect the change.
  it('keeps every row, with its values', () => {
    // There are rows to compare: every credit in the fixtures, for one.
    expect(before['credit']).toHaveLength(catalogFixtures.credits.length);
    expect(after).toMatchObject(before);
  });

  it('queues a graph sync when a row from before the upgrade changes', async () => {
    const { id } = await upgradeDatabase
      .updateTable('person')
      .set({ name: 'Wren A. Calloway' })
      .where('name', '=', 'Wren Calloway')
      .returning('id')
      .executeTakeFirstOrThrow();
    // Copying the fixtures in queued no jobs, so the write's job is the only
    // one.
    const { rows } = await sql<{
      key: string;
      queueName: string;
      taskIdentifier: string;
    }>`select key, queue_name, task_identifier from graphile_worker.jobs`.execute(
      upgradeDatabase,
    );
    expect(rows).toStrictEqual([
      { key: `person:${id}`, queueName: 'graph', taskIdentifier: 'sync_graph' },
    ]);
  });
});
