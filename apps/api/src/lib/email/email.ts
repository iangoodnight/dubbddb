import { createTransport } from 'nodemailer';

/** A message, in plain text. */
export interface Email {
  readonly subject: string;
  readonly text: string;
  readonly to: string;
}

/** Sends the API's email over SMTP. Closing it closes its connections. */
export interface Mailer extends Readonly<AsyncDisposable> {
  readonly send: (email: Email) => Promise<void>;
}

/** Where the API sends its email, and as whom (ADR 0024). */
export interface MailerOptions {
  /** The sender, such as `dubbddb <no-reply@dubbddb.com>`. */
  readonly from: string;
  readonly host: string;
  /**
   * The SMTP token that signs in as `username`, as Proton's are. Without both,
   * as with Mailpit, the mailer sends without signing in.
   */
  readonly password?: string | undefined;
  readonly port: number;
  readonly username?: string | undefined;
}

/** A mailer for `options`. Nodemailer stays behind this seam (ADR 0018). */
export function createMailer({
  from,
  host,
  password,
  port,
  username,
}: MailerOptions): Mailer {
  const isSigningIn = username !== undefined && password !== undefined;
  const transport = createTransport({
    host,
    port,
    // The submission port starts in plain text and upgrades with STARTTLS.
    // When the mailer signs in, it refuses to send the credentials, or the
    // mail, unless the upgrade succeeds.
    requireTLS: isSigningIn,
    secure: false,
    ...(isSigningIn && { auth: { pass: password, user: username } }),
  });
  return {
    send: async ({ subject, text, to }) => {
      await transport.sendMail({ from, subject, text, to });
    },
    // eslint-disable-next-line @typescript-eslint/require-await -- AsyncDisposable takes a function that returns a promise, and closing Nodemailer's connections has nothing to wait for.
    async [Symbol.asyncDispose]() {
      transport.close();
    },
  };
}
