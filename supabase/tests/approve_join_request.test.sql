-- approve_join_request must only work for a SuperAdmin of the Tribe, however it
-- is called. Uses the rows from scripts/seed.ts: `yarn supabase test db`.
begin;
select plan(8);

-- The outsider asks to join Tribe A
insert into public.group_join_requests (group_id, profile_id)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', id
from public.profile where email = 'outsider@trakka.test';

-- Decides the outsider's request as a signed-in user, or logged out when email
-- is null. Returns 'ok', or the error code if refused.
create function pg_temp.decide_as(user_email text, decision text) returns text
language plpgsql as $$
declare
  user_id uuid := (select id from auth.users where email = user_email);
  requester bigint := (select id from public.profile where email = 'outsider@trakka.test');
  api_role text := case when user_email is null then 'anon' else 'authenticated' end;
  outcome text := 'ok';
begin
  if user_email is not null and user_id is null then
    raise exception 'No seeded user %', user_email;
  end if;
  perform set_config('request.jwt.claims',
    json_build_object('sub', user_id, 'role', api_role)::text, true);
  execute format('set local role %I', api_role);
  begin
    perform public.approve_join_request(
      requester, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', decision);
  exception when others then
    outcome := sqlstate;
  end;
  reset role;
  return outcome;
end $$;

select is(pg_temp.decide_as(null, 'accept'), '42501',
  'a logged-out visitor is refused');
select is(pg_temp.decide_as('outsider@trakka.test', 'accept'), '42501',
  'a user cannot accept their own request, even as another Tribe''s SuperAdmin');
select is(pg_temp.decide_as('member@trakka.test', 'accept'), '42501',
  'a Member is refused');
select is(pg_temp.decide_as('admin@trakka.test', 'accept'), '42501',
  'an Admin is refused');
select is(pg_temp.decide_as('superadmin@trakka.test', 'anything'), '22023',
  'an unknown decision is refused');

select is(
  (select r.status from public.group_join_requests r
   join public.profile p on p.id = r.profile_id
   where p.email = 'outsider@trakka.test'), 'pending',
  'refused calls leave the request pending'
);

select is(pg_temp.decide_as('superadmin@trakka.test', 'accept'), 'ok',
  'the Tribe''s SuperAdmin can accept');
select is(
  (select pg.role_id from public.profile_group pg
   join public.profile p on p.id = pg.profile_id
   where p.email = 'outsider@trakka.test'
     and pg.group_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 3::smallint,
  'accepting adds the requester as a Member'
);

select * from finish();
rollback;
