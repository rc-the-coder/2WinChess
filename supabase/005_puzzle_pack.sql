begin;
create table if not exists public.puzzles (
 puzzle_id text primary key,
 fen text not null,
 moves text not null,
 rating integer not null,
 rating_deviation integer,
 popularity integer,
 nb_plays integer,
 themes text[] not null default '{}',
 opening_tags text[] not null default '{}',
 game_url text,
 source text not null default 'lichess'
);
create index if not exists puzzles_rating on public.puzzles(rating);
create index if not exists puzzles_themes on public.puzzles using gin(themes);
alter table public.puzzles enable row level security;
revoke all on public.puzzles from public, anon, authenticated;
grant select on public.puzzles to anon, authenticated;
grant select, insert, update on public.puzzles to service_role;
drop policy if exists puzzle_pack_read on public.puzzles;
create policy puzzle_pack_read on public.puzzles for select to anon, authenticated using (true);

-- The database clock owns the day. Only the server can claim slots.
create table if not exists twin.miss_days (
 user_id uuid references twin.profiles(user_id) on delete cascade,
 day date not null default (now() at time zone 'UTC')::date,
 ids text[] not null default '{}' check(cardinality(ids)<=5),
 primary key(user_id,day)
);
revoke all on twin.miss_days from public,anon,authenticated;
-- Keep the previous free selection on migration day only.
insert into twin.miss_days(user_id,ids)
select user_id,(array_agg(id order by saved_order desc))[1:5]
from twin.misses m where not exists(select 1 from twin.miss_days d where d.user_id=m.user_id)
group by user_id on conflict do nothing;
commit;
