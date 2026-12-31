begin;
create table if not exists twin.tracked_lichess_accounts(
 user_id uuid references twin.profiles(user_id) on delete cascade,
 username_lower text not null check(username_lower ~ '^[a-z0-9_-]{2,30}$'),
 is_primary boolean not null default false,
 primary key(user_id,username_lower)
);
create unique index if not exists one_lichess_primary on twin.tracked_lichess_accounts(user_id) where is_primary;
alter table twin.misses add column if not exists saved_order bigint generated always as identity;
create index if not exists misses_recent on twin.misses(user_id,saved_order desc);
create table if not exists twin.puzzle_days(
 user_id uuid references twin.profiles(user_id) on delete cascade,
 day date not null,
 opened text[] not null check(cardinality(opened) between 1 and 5),
 primary key(user_id,day)
);
revoke all on twin.puzzle_days,twin.tracked_lichess_accounts from public;
commit;
