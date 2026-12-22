// Prints a link that makes an admin account, which works once, for a day: for
// the first admin, or for a new one if every admin's access is lost (ADR 0016).
// The invitation's row, with no account as its inviter, records that this
// command made it; the link itself goes only to this terminal. Run it on an API
// machine (docs/recipes/production.md):
//
//   fly ssh console --app <app> --process-group api \
//     --command 'node apps/api/scripts/invite-admin.ts'
//
// Locally, `pnpm api:invite-admin` reads `.env`.
import { createDatabase } from '@dubbddb/db';

import { parseEnvironment } from '../src/environment.ts';
import { createInvitation } from '../src/invitations.ts';

/** How long the link works, in milliseconds: a day. */
const lifetime = 86_400_000;

const settings = parseEnvironment(process.env);
const webOrigin = settings.corsOrigins.at(0);

if (webOrigin === undefined) {
  process.stderr.write('CORS_ORIGINS names no web origin to link to.\n');
  process.exitCode = 1;
} else {
  await using database = createDatabase(settings.databaseUrl);
  const { expiresAt, token } = await createInvitation(database, {
    lifetime,
    role: 'admin',
  });
  process.stdout.write(
    `${webOrigin}/join#${token}\nIt makes one admin account, until ${expiresAt.toISOString()}.\n`,
  );
}
