-- Writes the SQL that rebuilds what `supabase db dump` leaves out: triggers on
-- auth.users, storage buckets and storage policies. Read-only, and it returns
-- no user data. Run it in prod's SQL Editor; the single cell it returns is the
-- input to scripts/buildBaseline.mjs.
select string_agg(statement, E'\n' order by part, statement) as extras
from (
  select 1 as part, pg_get_triggerdef(oid) || ';' as statement
  from pg_trigger
  where tgrelid = 'auth.users'::regclass and not tgisinternal

  union all

  select 2, format(
    'insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (%L, %L, %L, %L, %L) on conflict (id) do nothing;',
    id, name, public, file_size_limit, allowed_mime_types
  )
  from storage.buckets

  union all

  select 3, format(
    'create policy %I on %I.%I as %s for %s to %s%s%s;',
    policyname, schemaname, tablename, permissive, cmd,
    (select string_agg(quote_ident(r), ', ') from unnest(roles) as r),
    ' using (' || qual || ')',
    ' with check (' || with_check || ')'
  )
  from pg_policies
  where schemaname = 'storage'
) as statements;
