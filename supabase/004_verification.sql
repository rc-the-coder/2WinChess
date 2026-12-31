begin;
alter table twin.challenges drop constraint if exists challenges_purpose_check;
alter table twin.challenges add constraint challenges_purpose_check check(purpose in ('signup','login','enable','disable'));
alter table twin.challenges drop constraint if exists challenges_pkey;
alter table twin.challenges alter column user_id drop not null;
create unique index if not exists challenge_user on twin.challenges(user_id);
alter table twin.challenges add column if not exists signup_email text;
create unique index if not exists challenge_signup on twin.challenges(signup_email);
alter table twin.challenges drop constraint if exists challenge_subject;
alter table twin.challenges add constraint challenge_subject check(
 (purpose='signup' and user_id is null and signup_email is not null) or
 (purpose<>'signup' and user_id is not null and signup_email is null));
alter table twin.games add column if not exists source jsonb;
commit;