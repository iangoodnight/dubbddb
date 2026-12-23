import type { ReadonlyDeep } from '@dubbddb/contracts';
import * as Sentry from '@sentry/node';
import { z } from 'zod';

/** The parts of a report that tests look at. */
const exceptionValueSchema = z.object({ value: z.string() });
const exceptionSchema = z.object({ values: z.array(exceptionValueSchema) });
const reportSchema = z.looseObject({
  environment: z.string().optional(),
  exception: exceptionSchema.optional(),
  release: z.string().optional(),
  user: z.looseObject({}).optional(),
});
const itemHeaderSchema = z.object({ type: z.string() });

/** A report that Sentry would receive, in the parts that tests look at. */
export type Report = ReadonlyDeep<z.infer<typeof reportSchema>>;

/**
 * An item of an envelope: its type, such as `event` for an error report or
 * `sessions` for a count of sessions, and its payload.
 */
interface Item {
  readonly payload: string;
  readonly type: string;
}

/**
 * A Sentry envelope holds a header line, then two lines for each item: its
 * header, then its payload.
 */
const linesPerItem = 2;

/**
 * A transport for tests, and what it keeps instead of sending: every report,
 * and the type of every item it was sent, reports or not, so a test can check
 * what Sentry would receive. Both lists grow as items arrive.
 */
interface KeptReports {
  /** The type of each item, such as `event` or `sessions`, in order. */
  readonly itemTypes: readonly string[];
  /** Each report, in order. */
  readonly reports: readonly Report[];
  /** The transport to start Sentry with. */
  readonly transport: NonNullable<Sentry.NodeOptions['transport']>;
}

/** Waits until every report captured so far has reached the transport. */
export async function flushReports(): Promise<void> {
  const timeout = 5_000;
  await Sentry.flush(timeout);
}

/** Whether Sentry runs the integration named `name`. */
export function hasIntegration(name: string): boolean {
  return Sentry.getClient()?.getIntegrationByName(name) !== undefined;
}

/** A transport for tests that keeps what it's sent instead of sending it. */
export function keepReports(): KeptReports {
  const itemTypes: string[] = [];
  const reports: Report[] = [];
  return {
    itemTypes,
    reports,
    transport: (options) =>
      // eslint-disable-next-line @typescript-eslint/require-await -- Sentry's transport takes a function that returns a promise, and keeping a report has nothing to wait for.
      Sentry.createTransport(options, async (request) => {
        const items = itemsIn(request.body);
        itemTypes.push(...items.map(({ type }) => type));
        reports.push(
          ...items
            .filter(({ type }) => type === 'event')
            .map(({ payload }) => reportSchema.parse(JSON.parse(payload))),
        );
        return {};
      }),
  };
}

/** The items in an envelope as Sentry's SDK sends it. */
function itemsIn(body: string | Uint8Array): Item[] {
  const text = typeof body === 'string' ? body : new TextDecoder().decode(body);
  const lines = text
    .split('\n')
    .filter((line) => line !== '')
    .slice(1);
  return lines.flatMap((line, index) => {
    const payload = lines[index + 1];
    if (payload === undefined || index % linesPerItem !== 0) {
      return [];
    }
    const { type } = itemHeaderSchema.parse(JSON.parse(line));
    return { payload, type };
  });
}
