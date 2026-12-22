import { describe, expect, it, vi } from 'vitest';

import type { Email, Mailer } from '../lib/email/email.ts';
import { sendCodesBy } from '../sign-in-mail.ts';

/** A mailer that keeps what it's given, or refuses it with `error`. */
function mailerKeeping(sent: Email[], error?: Error): Mailer {
  return {
    send: async (email) => {
      sent.push(email);
      if (error !== undefined) {
        throw error;
      }
      await Promise.resolve();
    },
    [Symbol.asyncDispose]: async () => {
      await Promise.resolve();
    },
  };
}

describe('sendCodesBy', () => {
  it('emails a sign-in code', async () => {
    const sent: Email[] = [];
    sendCodesBy(
      mailerKeeping(sent),
      () => undefined,
    )({
      code: '12345678',
      email: 'ada@dubbddb.test',
      purpose: 'sign-in',
    });
    await vi.waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]).toMatchObject({
      subject: 'Your dubbddb sign-in code',
      to: 'ada@dubbddb.test',
    });
    expect(sent[0]?.text).toContain('12345678');
  });

  it('emails a code that confirms a new address', async () => {
    const sent: Email[] = [];
    sendCodesBy(
      mailerKeeping(sent),
      () => undefined,
    )({
      code: '87654321',
      email: 'ada.new@dubbddb.test',
      purpose: 'change-email',
    });
    await vi.waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]).toMatchObject({
      subject: 'Confirm your new address on dubbddb',
    });
    expect(sent[0]?.text).toContain('87654321');
  });

  it('reports a send that fails, since nothing else would', async () => {
    const reports: unknown[] = [];
    const refused = new Error('The server refused the message.');
    sendCodesBy(mailerKeeping([], refused), (error) => {
      reports.push(error);
    })({ code: '12345678', email: 'ada@dubbddb.test', purpose: 'sign-in' });
    await vi.waitFor(() => {
      expect(reports).toStrictEqual([refused]);
    });
  });
});
