# 0024. Proton sends the email, every account can sign in with a code, and invitations are links

- Status: accepted
- Date: 2026-12-21

## Context

[ADR 0016](0016-accounts-and-sign-in.md) settled accounts and sign-in
before any of it was built: Better Auth in the API, sign-in through
GitHub, Discord, or a code sent by email, and invitations during the
beta. Postmark was to send the codes, and any invitation an inviter
asked it to email. An account was to add sign-in by email on purpose,
from its account page.

Planning the build
([#48](https://github.com/iangoodnight/dubbddb/issues/48)) revisited
three of those choices:

- **Postmark's free plan** sends 100 emails a month, then nothing
  until the month turns, and its paid plan costs $15 a month for
  10,000. The beta's sign-ins would seldom reach 100, but a refused
  send stops email sign-in for everyone, without warning. dubbddb's
  mail is already at Proton, which receives the mail sent to
  `privacy@dubbddb.com`, and `dubbddb.com`'s SPF, DKIM, and DMARC
  records already name it. Proton's paid plans with a custom domain
  let an application send through SMTP, as one of the domain's
  addresses, with a token of its own, at no extra cost.
- **Better Auth signs an address in with a code** whenever an account
  has that address, whatever method made the account. Every account's
  address is verified when the account is made: a provider sign-in
  without a verified address is refused.
- **Emailing invitations** would spend email on people the maintainer
  can reach another way, and keep their addresses.

## Decision

### Email goes out over SMTP, through Proton

- **The API sends email over SMTP,** through Nodemailer behind its own
  seam
  ([ADR 0018](0018-tests-beside-code-and-libraries-behind-seams.md)).
  Staging and production submit it to Proton (`smtp.protonmail.ch`,
  port 587, STARTTLS) as an address of dubbddb's own at `dubbddb.com`,
  with an SMTP token for each environment. Development, CI, and the
  tests send it to Mailpit, a mail catcher in the local stack, so the
  tests run the same path as production.
- **Proton keeps a copy of each message** in the sending address's
  sent mail. The maintainer deletes them within 30 days, which the
  privacy policy states and the production recipe makes a step every
  four weeks.
- **Proton publishes no sending limit.** The volume is checked before
  signups open, at the release candidate, and the email moves to a
  transactional provider if it has outgrown a mailbox. Over SMTP, that
  move changes settings, not code.

### Every account can sign in with a code

- **Any account can sign in with a code sent to its address.** Each
  account's address was verified when the account was made, by its
  provider or by a code, so a code proves the same thing. Someone who
  loses their GitHub or Discord account can still get in. An account
  changes its address from its account page, with a code sent to the
  new one.
- **Codes go only to an address that has an account, or to whoever
  holds a valid invitation.** Anyone else gets the same answer, and
  nothing is sent, so nobody can use dubbddb to email strangers.

### Invitations are links

- **An invitation is a link** that the inviter copies and passes on
  however they like. dubbddb sends no invitations, and keeps no
  invitee's address.

## Considered alternatives

- **Postmark, as ADR 0016 chose.** A transactional service, with a
  sending reputation of its own, delivery logs, and its copies deleted
  after 45 days. But its free plan stops at 100 emails a month, its
  paid plan costs $15 a month, its account is approved by hand, and
  its DNS records are steps of their own.
- **Postmark's HTTP API.** A failed send answers at once, but
  development and the tests would need a second path to Mailpit,
  leaving production's untested.
- **Codes only for accounts that turn them on,** as ADR 0016 has it. A
  flag and a check of our own on both code routes, and someone locked
  out of their provider stays locked out.
- **Emailing invitations.** One step fewer for the inviter, but a
  message for each, and an invitee's address kept.

## Consequences

- Email costs nothing beyond the maintainer's Proton plan. Sign-in
  mail and the mail sent to `privacy@dubbddb.com` share one Proton
  account: if Proton ever restricts its sending, both stop.
- A message that Proton refuses outright fails the send, and is
  reported to Sentry. One that Proton accepts but can't deliver comes
  back to the sending address as a bounce.
- The privacy policy names Proton as sending dubbddb's email, and
  drops Postmark and the addresses of invitations.
- ADR 0016's Email section, its rule that an account adds sign-in by
  email on purpose, and its emailed invitations no longer hold. The
  rest of ADR 0016 does.

## Links

- [#48](https://github.com/iangoodnight/dubbddb/issues/48): the issue
  this ADR was written under
- [ADR 0016](0016-accounts-and-sign-in.md): accounts and sign-in,
  which this ADR partly supersedes
- [Proton: SMTP submission](https://proton.me/support/smtp-submission)
- [Postmark: pricing](https://postmarkapp.com/pricing)
