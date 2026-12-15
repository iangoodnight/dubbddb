// Sends Sentry a test error with the API's settings, to rehearse that reports
// arrive and alert (docs/recipes/production.md). Run it on an API machine:
//
//   fly ssh console --app <app> --process-group api \
//     --command 'node apps/api/scripts/report-test-error.ts'
import packageJson from '../package.json' with { type: 'json' };
import { parseEnvironment } from '../src/environment.ts';
import {
  releaseName,
  reportError,
  startMonitoring,
  stopMonitoring,
} from '../src/lib/monitoring/monitoring.ts';

const settings = parseEnvironment(process.env);

if (settings.monitoring.dsn === undefined) {
  process.stderr.write('SENTRY_DSN is not set, so nothing reports.\n');
  process.exitCode = 1;
} else {
  startMonitoring({
    ...settings.monitoring,
    release: releaseName(packageJson.version, settings.commit),
  });
  reportError(
    new Error(
      `A test error, sent on purpose at ${new Date().toISOString()} to rehearse Sentry's alerts.`,
    ),
  );
  await stopMonitoring();
  process.stdout.write(
    `Sent a test error to Sentry, for ${settings.monitoring.environment ?? 'no environment'}.\n`,
  );
}
