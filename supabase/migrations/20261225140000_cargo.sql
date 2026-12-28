-- Cargo's accounts and sync, for a project that other apps use too. Everything
-- lives in its own schema, with its own users. Nothing here touches public or
-- auth, and the Data API does not serve this schema. The only way in is the
-- function in ../functions/cargo, which works as the role below.
-- All of it or nothing.
begin;

create schema cargo;
revoke all on schema cargo from public;

create role cargo_app nologin noinherit;
grant cargo_app to postgres;
grant usage on schema cargo to cargo_app;

create table cargo.users (
  id       uuid primary key default gen_random_uuid(),
  email    text not null unique check (email = lower(email) and char_length(email) between 3 and 320),
  password text not null,  -- scrypt
  recovery bytea not null, -- sha256 of a random code
  name     text not null default '' check (char_length(name) <= 80),
  color    text not null default 'cargo' check (color ~ '^[a-z]{1,20}$'),
  made_at  timestamptz not null default now()
);

-- Who is signed in. The token itself is only on your computer.
create table cargo.sessions (
  token   bytea primary key, -- sha256
  user_id uuid not null references cargo.users(id) on delete cascade,
  seen_at timestamptz not null default now()
);
create index sessions_user_idx on cargo.sessions (user_id, seen_at);

-- One row for every bookmark, setting, skill and visit. A deleted one stays as
-- an empty row, so the other computers hear about it.
create table cargo.items (
  owner_id   uuid not null references cargo.users(id) on delete cascade,
  kind       text not null check (kind in ('bookmark', 'setting', 'skill', 'visit')),
  key        text not null check (char_length(key) between 1 and 80),
  value      jsonb check (value is null or octet_length(value::text) <= 100000),
  deleted    boolean not null default false,
  changed_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, kind, key),
  check (deleted = (value is null))
);
create index items_changed_idx on cargo.items (owner_id, kind, changed_at);

-- Your computers, with their open tabs if you share them.
create table cargo.devices (
  owner_id   uuid not null references cargo.users(id) on delete cascade,
  id         text not null check (id ~ '^[a-z0-9-]{8,40}$'),
  name       text not null check (char_length(name) between 1 and 80),
  tabs       jsonb not null default '[]' check (jsonb_typeof(tabs) = 'array' and octet_length(tabs::text) <= 200000),
  changed_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, id)
);

-- Counts tries, so nobody can guess passwords. Kept for a day.
create table cargo.tries (
  what text not null,
  at   timestamptz not null default now()
);
create index tries_idx on cargo.tries (what, at);

grant select, insert, update, delete on all tables in schema cargo to cargo_app;

alter table cargo.users enable row level security;
alter table cargo.sessions enable row level security;
alter table cargo.items enable row level security;
alter table cargo.devices enable row level security;
alter table cargo.tries enable row level security;

create policy users_app on cargo.users to cargo_app using (true) with check (true);
create policy sessions_app on cargo.sessions to cargo_app using (true) with check (true);
create policy tries_app on cargo.tries to cargo_app using (true) with check (true);
-- What you keep is only there for you, even if the function forgets to ask.
create policy items_own on cargo.items to cargo_app
  using (owner_id = (select nullif(current_setting('cargo.user', true), '')::uuid))
  with check (owner_id = (select nullif(current_setting('cargo.user', true), '')::uuid));
create policy devices_own on cargo.devices to cargo_app
  using (owner_id = (select nullif(current_setting('cargo.user', true), '')::uuid))
  with check (owner_id = (select nullif(current_setting('cargo.user', true), '')::uuid));

commit;
