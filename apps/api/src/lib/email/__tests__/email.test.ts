import { latestMessageTo } from '@dubbddb/testing';
import { describe, expect, inject, it } from 'vitest';

import { createMailer } from '../email.ts';

const mailpit = inject('mailpit');

const options = {
  from: 'dubbddb <no-reply@dubbddb.test>',
  host: mailpit.smtp.host,
  port: mailpit.smtp.port,
};

describe('createMailer', () => {
  it('sends a message, in plain text, from the sender', async () => {
    await using mailer = createMailer(options);
    await mailer.send({
      subject: 'A test message',
      text: 'Sent by the mailer test.',
      to: 'mailer-test@dubbddb.test',
    });
    await expect(
      latestMessageTo(mailpit, 'mailer-test@dubbddb.test'),
    ).resolves.toContain('Sent by the mailer test.');
  });

  it('refuses to sign in without TLS', async () => {
    // Mailpit offers no STARTTLS, so a mailer that signs in, as Proton's does,
    // must refuse rather than send its token in plain text.
    await using mailer = createMailer({
      ...options,
      password: 'a-token',
      username: 'no-reply@dubbddb.test',
    });
    await expect(
      mailer.send({
        subject: 'Never sent',
        text: 'This message needs TLS.',
        to: 'mailer-tls-test@dubbddb.test',
      }),
    ).rejects.toThrow(/STARTTLS/v);
    await expect(
      latestMessageTo(mailpit, 'mailer-tls-test@dubbddb.test'),
    ).resolves.toBeUndefined();
  });
});
