// Accounts and sign-in, from docs/decisions/0016-accounts-and-sign-in.md and
// docs/decisions/0024-mail-codes-and-invitation-links.md. Better Auth keeps the
// first five tables, under its own names, through @dubbddb/db's Kysely, whose
// camelCase plugin maps them onto these snake_case columns: "user" holds an
// account, session its sessions, account the providers it signs in with,
// verification its sign-in codes, and rate_limit the counts behind the limits
// on signing in. invitation is dubbddb's own.
import type { Kysely } from 'kysely';
import { sql } from 'kysely';

export async function up(database: Kysely<unknown>): Promise<void> {
  // Each role adds to the rights of those before it (ADR 0016).
  await sql`
    create type account_role as enum ('contributor', 'trusted', 'moderator', 'admin')
  `.execute(database);

  // An account. The public name, which its edits show, comes with the license
  // agreement, on the step after its first sign-in (ADR 0017), so both are
  // empty until then. name and image stay empty, since dubbddb keeps neither
  // the name nor the picture a provider sends; Better Auth's schema has the
  // columns.
  await sql`
    create table "user" (
      id uuid primary key default uuidv7(),
      name text not null check (name = ''),
      email text not null unique,
      email_verified boolean not null default false,
      image text check (image is null),
      role account_role not null default 'contributor',
      banned boolean not null default false,
      ban_reason text,
      ban_expires timestamptz,
      public_name text check (
        char_length(public_name) between 2 and 32
        and public_name is nfc normalized
      ),
      license text,
      license_agreed_at timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      check ((license is null) = (license_agreed_at is null))
    )
  `.execute(database);

  // Public names are unique whatever their case, so no curator can pass for
  // another by a capital letter.
  await sql`
    create unique index user_public_name_key on "user" (lower(public_name))
  `.execute(database);

  // A session, named by the random token in its cookie. impersonated_by stays
  // empty, since no role may act as another account (ADR 0016); Better Auth's
  // admin plugin has the column.
  await sql`
    create table session (
      id uuid primary key default uuidv7(),
      user_id uuid not null references "user" on delete cascade,
      token text not null unique,
      expires_at timestamptz not null,
      ip_address text,
      user_agent text,
      impersonated_by text check (impersonated_by is null),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `.execute(database);
  await sql`
    create index session_user_id_idx on session (user_id)
  `.execute(database);

  // A provider an account signs in with, and the account's id there. No
  // provider's tokens are kept, and no password exists to keep (ADR 0016), so
  // those columns of Better Auth's stay empty.
  await sql`
    create table account (
      id uuid primary key default uuidv7(),
      user_id uuid not null references "user" on delete cascade,
      provider_id text not null,
      account_id text not null,
      access_token text,
      refresh_token text,
      id_token text,
      access_token_expires_at timestamptz,
      refresh_token_expires_at timestamptz,
      scope text,
      password text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      unique (provider_id, account_id),
      check (
        access_token is null
        and refresh_token is null
        and id_token is null
        and password is null
      )
    )
  `.execute(database);
  await sql`
    create index account_user_id_idx on account (user_id)
  `.execute(database);

  // A sign-in code, stored as a keyed hash with its tries, under an identifier
  // that hashes the address it was sent to. Better Auth derives each row's id
  // from its identifier.
  await sql`
    create table verification (
      id uuid primary key default uuidv7(),
      identifier text not null,
      value text not null,
      expires_at timestamptz not null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `.execute(database);
  await sql`
    create index verification_identifier_idx on verification (identifier)
  `.execute(database);

  // The requests counted against each limit on signing in, by address and
  // route, so every API machine shares them. last_request is in
  // milliseconds since 1970, as Better Auth keeps it.
  await sql`
    create table rate_limit (
      id uuid primary key default uuidv7(),
      key text not null unique,
      count integer not null,
      last_request bigint not null
    )
  `.execute(database);

  // An invitation: a link that works once, until it expires or is revoked
  // (ADR 0016). Only the SHA-256 of its token is kept. The account it makes
  // takes its role, contributor unless it's the first admin's, which a command
  // makes, so that one has no inviter.
  await sql`
    create table invitation (
      id uuid primary key default uuidv7(),
      token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
      role account_role not null default 'contributor',
      created_by uuid references "user" on delete set null,
      created_at timestamptz not null default now(),
      expires_at timestamptz not null,
      used_by uuid references "user" on delete set null,
      used_at timestamptz,
      revoked_at timestamptz,
      check (expires_at > created_at),
      check (used_at is null or revoked_at is null)
    )
  `.execute(database);

  // The invitations that can still be used: neither used, revoked, nor
  // expired. Checking one means reading it here.
  await sql`
    create view usable_invitation as
      select id, token_hash, role, created_by, expires_at
      from invitation
      where used_at is null and revoked_at is null and expires_at > now()
  `.execute(database);
}
