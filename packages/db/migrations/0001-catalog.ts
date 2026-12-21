// The catalog from docs/decisions/0002-catalog-model.md: a credit joins a
// person, a character, and a production, and a production is one language
// version of a work. Every credit cites at least one source.
import type { Kysely } from 'kysely';
import { sql } from 'kysely';

export async function up(database: Kysely<unknown>): Promise<void> {
  // A BCP 47 tag: a language, then an optional script and region, such as
  // `en`, `ja`, `ja-Latn`, or `pt-BR`.
  await sql`
    create domain language_tag as text
      check (value ~ '^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|[0-9]{3}))?$')
  `.execute(database);

  // A name or title: at least one character, no surrounding whitespace, no
  // control characters, NFC-normalized so one name has one spelling, and at
  // most 300 characters.
  await sql`
    create domain label as text
      check (
        value ~ '^[^[:space:]](.*[^[:space:]])?$'
        and value !~ '[[:cntrl:]]'
        and value is nfc normalized
        and char_length(value) <= 300
      )
  `.execute(database);

  // Fixed vocabularies are enums, so the generated types are unions of their
  // values.
  await sql`
    create type person_alias_kind as enum ('native', 'romanized', 'stage', 'other')
  `.execute(database);
  await sql`
    create type work_medium as enum ('anime', 'game', 'live_action', 'western_animation')
  `.execute(database);
  await sql`
    create type credit_role as enum ('main', 'supporting', 'background')
  `.execute(database);

  // Each edit raises `version` by one, for the edit model's conflict checks,
  // and moves `updated_at`.
  await sql`
    create function record_update() returns trigger
    language plpgsql as $$
    begin
      new.version := old.version + 1;
      new.updated_at := now();
      return new;
    end;
    $$
  `.execute(database);

  await sql`
    create table person (
      id uuid primary key default uuidv7(),
      name label not null,
      name_language language_tag not null,
      version integer not null default 1 check (version >= 1),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `.execute(database);

  // Other names for a person: in their native script, romanized, or a stage
  // name.
  await sql`
    create table person_alias (
      id uuid primary key default uuidv7(),
      person_id uuid not null references person (id) on delete cascade,
      name label not null,
      language language_tag not null,
      kind person_alias_kind not null,
      unique (person_id, name, language)
    )
  `.execute(database);

  await sql`
    create table work (
      id uuid primary key default uuidv7(),
      title label not null,
      title_language language_tag not null,
      medium work_medium not null,
      version integer not null default 1 check (version >= 1),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `.execute(database);

  // One language version of a work, such as the Japanese original or one
  // studio's English dub.
  await sql`
    create table production (
      id uuid primary key default uuidv7(),
      work_id uuid not null references work (id),
      name label not null,
      language language_tag not null,
      is_original boolean not null default false,
      version integer not null default 1 check (version >= 1),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      unique (work_id, name)
    )
  `.execute(database);

  await sql`
    create unique index production_one_original_per_work
      on production (work_id) where is_original
  `.execute(database);

  await sql`
    create table "character" (
      id uuid primary key default uuidv7(),
      name label not null,
      name_language language_tag not null,
      version integer not null default 1 check (version >= 1),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `.execute(database);

  await sql`
    create table credit (
      id uuid primary key default uuidv7(),
      person_id uuid not null references person (id),
      character_id uuid not null references "character" (id),
      production_id uuid not null references production (id),
      role credit_role not null,
      credited_as label,
      version integer not null default 1 check (version >= 1),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      unique (person_id, character_id, production_id)
    )
  `.execute(database);

  await sql`create index credit_character_id_idx on credit (character_id)`.execute(
    database,
  );
  await sql`create index credit_production_id_idx on credit (production_id)`.execute(
    database,
  );

  await sql`
    create table source (
      id uuid primary key default uuidv7(),
      title label not null,
      url text unique
        check (url ~ '^https?://[^[:space:]]+$' and char_length(url) <= 2000),
      version integer not null default 1 check (version >= 1),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  `.execute(database);

  // Which sources back a credit, and where in each source, such as "Episode 1,
  // end credits".
  await sql`
    create table credit_source (
      credit_id uuid not null references credit (id) on delete cascade,
      source_id uuid not null references source (id),
      detail label,
      primary key (credit_id, source_id)
    )
  `.execute(database);

  await sql`create index credit_source_source_id_idx on credit_source (source_id)`.execute(
    database,
  );

  for (const table of [
    'person',
    'work',
    'production',
    'character',
    'credit',
    'source',
  ]) {
    await sql`
      create trigger record_update before update on ${sql.table(table)}
        for each row execute function record_update()
    `.execute(database);
  }

  // A credit has to cite at least one source by the end of the transaction
  // that writes it. The checks are deferred, so a credit and its sources can
  // be inserted in either order.
  await sql`
    create function credit_cites_a_source() returns trigger
    language plpgsql as $$
    begin
      if not exists (select from credit_source where credit_id = new.id) then
        raise exception 'credit % cites no source', new.id
          using errcode = 'check_violation', constraint = 'credit_cites_a_source';
      end if;
      return null;
    end;
    $$
  `.execute(database);

  await sql`
    create constraint trigger credit_cites_a_source
      after insert on credit
      deferrable initially deferred
      for each row execute function credit_cites_a_source()
  `.execute(database);

  await sql`
    create function credit_keeps_a_source() returns trigger
    language plpgsql as $$
    begin
      if exists (select from credit where id = old.credit_id)
        and not exists (
          select from credit_source where credit_id = old.credit_id
        ) then
        raise exception 'credit % would cite no source', old.credit_id
          using errcode = 'check_violation', constraint = 'credit_cites_a_source';
      end if;
      return null;
    end;
    $$
  `.execute(database);

  await sql`
    create constraint trigger credit_keeps_a_source
      after delete or update of credit_id on credit_source
      deferrable initially deferred
      for each row execute function credit_keeps_a_source()
  `.execute(database);
}
