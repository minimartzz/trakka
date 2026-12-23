-- Who may upload, replace or remove a file in the images bucket. Uses the rows
-- from scripts/seed.ts: `yarn supabase test db`.
begin;
select plan(14);

-- Whether storage accepts a new file from a signed-in user, or logged out when
-- email is null. The attempt is always undone.
create function pg_temp.can_upload(user_email text, object_name text) returns boolean
language plpgsql as $$
declare
  user_id uuid := (select id from auth.users where email = user_email);
  api_role text := case when user_email is null then 'anon' else 'authenticated' end;
  allowed boolean;
begin
  if user_email is not null and user_id is null then
    raise exception 'No seeded user %', user_email;
  end if;
  perform set_config('request.jwt.claims',
    json_build_object('sub', user_id, 'role', api_role)::text, true);
  execute format('set local role %I', api_role);
  begin
    insert into storage.objects (bucket_id, name) values ('images', object_name);
    raise exception 'undo' using errcode = 'P0099';
  exception
    when sqlstate 'P0099' then allowed := true;
    when insufficient_privilege then allowed := false;
  end;
  reset role;
  return allowed;
end $$;

create function pg_temp.avatar(user_email text) returns text language sql as $$
  select 'avatars/' || id || '.webp' from public.profile where email = user_email
$$;

select ok(pg_temp.can_upload('member@trakka.test', pg_temp.avatar('member@trakka.test')),
  'a user can set their avatar');
select ok(pg_temp.can_upload('member@trakka.test',
  (select 'avatars/' || id || '.webp' from auth.users where email = 'member@trakka.test')),
  'a user can set their avatar during onboarding');
select ok(not pg_temp.can_upload('outsider@trakka.test', pg_temp.avatar('member@trakka.test')),
  'a user cannot set someone else''s avatar');
select ok(not pg_temp.can_upload('member@trakka.test', 'avatars/generic_profile.png'),
  'a user cannot replace the shared default');
select ok(not pg_temp.can_upload(null, pg_temp.avatar('member@trakka.test')),
  'a logged-out visitor cannot set an avatar');

select ok(pg_temp.can_upload('superadmin@trakka.test', 'groups/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp'),
  'a SuperAdmin can set their Tribe''s image');
select ok(not pg_temp.can_upload(who, 'groups/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp'),
  coalesce(who, 'a logged-out visitor') || ' cannot set Tribe A''s image')
from unnest(array['admin@trakka.test', 'member@trakka.test', 'outsider@trakka.test', null]) who;

select ok(pg_temp.can_upload('member@trakka.test', 'groups/12345678-1234-4123-8123-123456789abc.webp'),
  'a user can upload an image for a Tribe they are about to create');
select ok(not pg_temp.can_upload('member@trakka.test', 'groups/anything.webp'),
  'a Tribe image must be named after a Tribe id');

select results_eq(
  $$ select file_size_limit, allowed_mime_types from storage.buckets where id = 'images' $$,
  $$ values (2097152::bigint, array['image/webp']) $$,
  'the bucket only takes WebP images up to 2 MB'
);
select is(
  (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'),
  1::bigint, 'no other policy grants access to files'
);

select * from finish();
rollback;
