-- Through the Supabase API, a user can only read their own profile and
-- notifications; everything else goes through the app. Uses the rows from
-- scripts/seed.ts: `yarn supabase test db`.
begin;
select plan(14);

insert into public.group_invites (group_id, code, created_by)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'rls-test', id
from public.profile where email = 'superadmin@trakka.test';

insert into public.notifications (profile_id, type)
select id, 'rls-test' from public.profile
where email in ('member@trakka.test', 'admin@trakka.test');

-- Runs a query or write as a signed-in user, or logged out when email is null.
-- Returns the rows seen or changed, or -1 if refused outright.
create function pg_temp.rows_as(user_email text, statement text) returns bigint
language plpgsql as $$
declare
  user_id uuid := (select id from auth.users where email = user_email);
  api_role text := case when user_email is null then 'anon' else 'authenticated' end;
  affected bigint;
begin
  if user_email is not null and user_id is null then
    raise exception 'No seeded user %', user_email;
  end if;
  perform set_config('request.jwt.claims',
    json_build_object('sub', user_id, 'role', api_role)::text, true);
  execute format('set local role %I', api_role);
  begin
    execute statement;
    get diagnostics affected = row_count;
  exception when insufficient_privilege then
    affected := -1;
  end;
  reset role;
  return affected;
end $$;

-- Logged out: nothing is readable
select cmp_ok(pg_temp.rows_as(null, 'select 1 from public.' || quote_ident(t)),
  '<=', 0::bigint, 'a logged-out visitor cannot read ' || t)
from unnest(array['profile', 'notifications', 'group_invites', 'group', 'profile_group']) t;

-- Signed in: own rows only
select is(pg_temp.rows_as('member@trakka.test', 'select 1 from public.profile'),
  1::bigint, 'a user can read one profile');
select is(pg_temp.rows_as('member@trakka.test',
  $$ select 1 from public.profile where uuid = auth.uid() $$),
  1::bigint, 'and it is their own');
select is(pg_temp.rows_as('member@trakka.test', 'select 1 from public.notifications'),
  1::bigint, 'a user can read only their own notifications');
select cmp_ok(pg_temp.rows_as('member@trakka.test', 'select 1 from public.group_invites'),
  '<=', 0::bigint, 'a user cannot read invite codes');

-- Notifications are only written by the app
select cmp_ok(pg_temp.rows_as(null,
  $$ insert into public.notifications (profile_id, type) values (1, 'x') $$),
  '<=', 0::bigint, 'a logged-out visitor cannot create a notification');
select cmp_ok(pg_temp.rows_as('member@trakka.test',
  $$ insert into public.notifications (profile_id, type) values (1, 'x') $$),
  '<=', 0::bigint, 'a user cannot create a notification');
select cmp_ok(pg_temp.rows_as('member@trakka.test',
  'update public.notifications set is_read = true'),
  '<=', 0::bigint, 'a user cannot change notifications');
select cmp_ok(pg_temp.rows_as('member@trakka.test',
  'delete from public.notifications'),
  '<=', 0::bigint, 'a user cannot delete notifications');

select is_empty(
  $$ select tablename from pg_policies
     where schemaname = 'public' and roles && array['public', 'anon']::name[] $$,
  'no policy applies to logged-out visitors'
);

select * from finish();
rollback;
