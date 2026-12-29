export type { Database, DatabaseOptions } from './database.ts';
export { createDatabase, lockTable, pingDatabase } from './database.ts';
export { inOrder } from './in-order.ts';
export {
  createMigrator,
  migrate,
  migrateToLatest,
  migrationFolder,
} from './migrator.ts';
// The type of what createDatabase returns. The package is the apps' only way to
// Kysely (ADR 0018).
export type { Kysely } from 'kysely';
