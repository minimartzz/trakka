-- RLS tests against the rows from scripts/seed.ts: `yarn supabase test db`.
-- These are the writes that must fail whatever the policies look like. The
-- full matrix is issue #60.
begin;
select plan(4);

-- Runs a statement as a signed-in user, or logged out when email is null.
-- Being refused outright and quietly matching no rows both count as blocked,
-- so each test checks the data afterwards.
create function pg_temp.run_as(user_email text, statement text) returns void
language plpgsql as $$
declare
  user_id uuid := (select id from auth.users where email = user_email);
begin
  if user_email is not null and user_id is null then
    raise exception 'No seeded user %', user_email;
  end if;
  perform set_config('request.jwt.claims', json_build_object(
    'sub', user_id,
    'role', case when user_id is null then 'anon' else 'authenticated' end
  )::text, true);
  execute format('set local role %I',
    case when user_id is null then 'anon' else 'authenticated' end);
  begin
    execute statement;
  exception when insufficient_privilege then
    null;
  end;
  reset role;
end $$;

select is_empty(
  $$ select relname from pg_class
     where relnamespace = 'public'::regnamespace
       and relkind in ('r', 'p') and not relrowsecurity $$,
  'every public table has RLS enabled'
);

select pg_temp.run_as(null, 'delete from public.profile_group');
select is(
  (select count(*) from public.profile_group), 5::bigint,
  'a logged-out visitor cannot remove Tribe members'
);

select pg_temp.run_as('member@trakka.test', 'update public.profile_group set role_id = 1');
select is(
  (select pg.role_id from public.profile_group pg
   join public.profile p on p.id = pg.profile_id
   where p.email = 'member@trakka.test'), 3::smallint,
  'a Member cannot make themselves a SuperAdmin'
);

select pg_temp.run_as('outsider@trakka.test', $$
  insert into public.profile_group (profile_id, group_id, role_id)
  select id, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 1
  from public.profile where email = 'outsider@trakka.test'
$$);
select is_empty(
  $$ select 1 from public.profile_group pg
     join public.profile p on p.id = pg.profile_id
     where p.email = 'outsider@trakka.test'
       and pg.group_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$,
  'a user cannot add themselves to another Tribe'
);

select * from finish();
rollback;
