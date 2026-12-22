import type { CodeMessage } from './lib/auth/auth.ts';
import type { Mailer } from './lib/email/email.ts';

/** How long a code works, in minutes, as the email says (ADR 0016). */
const codeMinutes = 10;

/**
 * Sends each code through `mailer`, without the caller waiting, and passes any
 * failure to `report`, since Better Auth would otherwise drop it.
 */
export function sendCodesBy(
  mailer: Mailer,
  report: (error: unknown) => void,
): (message: CodeMessage) => void {
  return (message) => {
    sendCode(mailer, message, report);
  };
}

/**
 * The email that carries a code: for signing in, or for confirming an address
 * an account is moving to.
 */
function emailFor({ code, purpose }: CodeMessage): {
  readonly subject: string;
  readonly text: string;
} {
  return purpose === 'sign-in'
    ? {
        subject: 'Your dubbddb sign-in code',
        text: [
          `Your code for signing in to dubbddb is ${code}.`,
          '',
          `It works once, for ${String(codeMinutes)} minutes. If you didn't ask for it, you can ignore this email: nobody can sign in without the code.`,
        ].join('\n'),
      }
    : {
        subject: 'Confirm your new address on dubbddb',
        text: [
          `Your code for moving your dubbddb account to this address is ${code}.`,
          '',
          `It works once, for ${String(codeMinutes)} minutes. If you didn't ask for it, you can ignore this email: no account moves without the code.`,
        ].join('\n'),
      };
}

/** Sends one code, and passes a failure to `report` instead of rejecting. */
async function sendCode(
  mailer: Mailer,
  message: CodeMessage,
  report: (error: unknown) => void,
): Promise<void> {
  try {
    await mailer.send({ ...emailFor(message), to: message.email });
  } catch (error) {
    report(error);
  }
}
