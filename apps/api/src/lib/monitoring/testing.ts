import * as Sentry from '@sentry/node';
import { z } from 'zod';

/**
The parts of a report that tests look at.
*/
const exceptionValueSchema = z.object({ value: z.string() });
const exceptionSchema = z.object({ values: z.array(exceptionValueSchema) });
const reportSchema = z.looseObject({
  environment: z.string().optional(),
  exception: exceptionSchema.optional(),
  release: z.string().optional(),
  user: z.looseObject({}).optional(),
});
const itemHeaderSchema = z.object({ type: z.string() });

export type Report = z.infer<typeof reportSchema>;

/**
A Sentry envelope holds a header line, then two lines for each item: its
header, then its payload.
*/
const linesPerItem = 2;

/**
Waits until every report captured so far has reached the transport.
*/
export async function flushReports(): Promise<void> {
  const timeout = 5_000;
  await Sentry.flush(timeout);
}

/**
A transport for tests that keeps every report in `reports` instead of sending
it, so a test can check what Sentry would receive.
*/
export function keepReportsIn(
  reports: Report[],
): NonNullable<Sentry.NodeOptions['transport']> {
  return (options) =>
    // eslint-disable-next-line @typescript-eslint/require-await -- Sentry's transport takes a function that returns a promise, and keeping a report has nothing to wait for.
    Sentry.createTransport(options, async (request) => {
      reports.push(...reportsIn(request.body));
      return {};
    });
}

/**
The error reports in an envelope as Sentry's SDK sends it.
*/
function reportsIn(body: string | Uint8Array): Report[] {
  const text = typeof body === 'string' ? body : new TextDecoder().decode(body);
  const items = text
    .split('\n')
    .filter((line) => line !== '')
    .slice(1);
  return items.flatMap((line, index) => {
    const payload = items[index + 1];
    if (payload === undefined || index % linesPerItem !== 0) {
      return [];
    }
    const { type } = itemHeaderSchema.parse(JSON.parse(line));
    return type === 'event' ? [reportSchema.parse(JSON.parse(payload))] : [];
  });
}
