import { GenericContainer, Wait } from 'testcontainers';
import { z } from 'zod';

import { composeImage } from './compose.ts';

/**
 * Mailpit's ports in its container: SMTP, which takes mail, and HTTP, which
 * serves its web page and its API.
 */
const smtpPort = 1_025;
const httpPort = 8_025;

/** A throwaway Mailpit, started by `startMailpit`. */
export interface StartedMailpit {
  /** Where to send mail over SMTP. */
  readonly smtp: { readonly host: string; readonly port: number };
  /** Stops and removes the container. */
  readonly stop: () => Promise<void>;
  /** The address of Mailpit's API, such as `http://localhost:55001`. */
  readonly url: string;
}

/**
 * The parts of Mailpit's search results that the tests read: each message's id,
 * newest first.
 */
const messageSchema = z.object({ ID: z.string() });
const searchResultsSchema = z.object({ messages: z.array(messageSchema) });

/**
 * The text of the newest message Mailpit holds for `address`, or `undefined`
 * when it holds none. Each test sends to an address of its own, since the tests
 * share one Mailpit and run in any order.
 */
export async function latestMessageTo(
  mailpit: Pick<StartedMailpit, 'url'>,
  address: string,
): Promise<string | undefined> {
  const search = new URL('/api/v1/search', mailpit.url);
  search.searchParams.set('query', `to:"${address}"`);
  const response = await fetch(search);
  const results: unknown = await response.json();
  const [newest] = searchResultsSchema.parse(results).messages;
  if (newest === undefined) {
    return undefined;
  }
  const message = await fetch(new URL(`/view/${newest.ID}.txt`, mailpit.url));
  return await message.text();
}

/**
 * Starts a throwaway Mailpit from the local stack's image, once its API
 * answers.
 */
export async function startMailpit(): Promise<StartedMailpit> {
  const image = await composeImage('mailpit');
  const answersItsApi = Wait.forHttp('/readyz', httpPort);
  const container = await new GenericContainer(image)
    .withExposedPorts(smtpPort, httpPort)
    .withWaitStrategy(answersItsApi)
    .start();
  const host = container.getHost();
  return {
    smtp: { host, port: container.getMappedPort(smtpPort) },
    stop: async () => {
      await container.stop();
    },
    url: `http://${host}:${String(container.getMappedPort(httpPort))}`,
  };
}
