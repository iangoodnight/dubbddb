// Applies every pending migration to the database at DATABASE_URL. Run it with
// `pnpm db:migrate` from the repository root, which reads `.env`.
import { migrate } from './migrator.ts';

const connectionString = process.env['DATABASE_URL'];

if (connectionString === undefined || connectionString === '') {
  process.stderr.write(
    'DATABASE_URL is not set. Copy .env.example to .env, or set it in the environment.\n',
  );
  process.exitCode = 1;
} else {
  const results = await migrate(connectionString);
  for (const { migrationName, status } of results) {
    process.stdout.write(`${status}: ${migrationName}\n`);
  }
  if (results.length === 0) {
    process.stdout.write('The database is up to date.\n');
  }
}
