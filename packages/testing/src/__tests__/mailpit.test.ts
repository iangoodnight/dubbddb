import { afterAll, describe, expect, it } from 'vitest';

import { latestMessageTo, startMailpit } from '../mailpit.ts';

/**
 * How long Mailpit may take to start: longer the first time, when Docker pulls
 * its image.
 */
const startTimeout = 120_000;

const mailpit = await startMailpit();

afterAll(async () => {
  await mailpit.stop();
}, startTimeout);

/** The address the tests send to. */
const reader = 'reader@dubbddb.test';

/**
 * Hands Mailpit a message for `reader` through its own API for sending, which
 * needs no SMTP client.
 */
async function send(text: string): Promise<void> {
  /* eslint-disable @typescript-eslint/naming-convention -- Mailpit's API names its fields in PascalCase. */
  const message = {
    From: { Email: 'sender@dubbddb.test' },
    Subject: 'A test message',
    Text: text,
    To: [{ Email: reader }],
  };
  /* eslint-enable @typescript-eslint/naming-convention -- The rest uses the usual names. */
  const response = await fetch(new URL('/api/v1/send', mailpit.url), {
    body: JSON.stringify(message),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
  expect(response.ok).toBe(true);
}

describe('startMailpit', () => {
  it('answers on its SMTP and HTTP ports', () => {
    expect(mailpit.smtp.port).toBeGreaterThan(0);
    expect(new URL(mailpit.url).protocol).toBe('http:');
  });
});

describe('latestMessageTo', () => {
  it('reads the newest message sent to an address', async () => {
    await send('The first message.');
    await send('The second message.');
    await expect(latestMessageTo(mailpit, reader)).resolves.toContain(
      'The second message.',
    );
  });

  it('finds nothing for an address no message went to', async () => {
    await expect(
      latestMessageTo(mailpit, 'nobody@dubbddb.test'),
    ).resolves.toBeUndefined();
  });
});
