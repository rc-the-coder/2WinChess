begin;
create schema if not exists twin;
revoke all on schema twin from public;
create table twin.profiles(
 user_id uuid primary key references auth.users(id) on delete cascade,
 email text not null,
 two_factor_enabled boolean not null default false,
 last_sent timestamptz
);
create table twin.sessions(
 token_hash text primary key,
 user_id uuid not null references twin.profiles on delete cascade,
 expires timestamptz not null default now()+interval '14 days'
);
create index on twin.sessions(user_id);
create table twin.challenges(
 user_id uuid primary key references twin.profiles on delete cascade,
 ticket_hash text unique not null,
 code_hash text not null,
 purpose text not null check (purpose in ('login','enable','disable')),
 attempts int not null default 0,
 expires timestamptz not null default now()+interval '10 minutes'
);
create table twin.tracked_chesscom_accounts(
 user_id uuid references twin.profiles on delete cascade,
 username_lower text check(username_lower ~ '^[a-z0-9_-]{2,50}$'),
 is_primary boolean not null default false,
 primary key(user_id,username_lower)
);
create unique index one_primary on twin.tracked_chesscom_accounts(user_id) where is_primary;
create table twin.games(
 user_id uuid references twin.profiles on delete cascade,
 id text, pgn text not null, created_at timestamptz default clock_timestamp(),
 primary key(user_id,id)
);
create table twin.misses(
 user_id uuid references twin.profiles on delete cascade,
 id text, puzzle jsonb not null, primary key(user_id,id)
);
create table twin.solved(
 user_id uuid references twin.profiles on delete cascade,
 id text, primary key(user_id,id)
);
commit;

