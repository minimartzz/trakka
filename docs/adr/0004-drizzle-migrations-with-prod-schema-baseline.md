# Drizzle migrations with a production-schema baseline

The database schema used to exist only in the two hosted Supabase projects, prod and dev, with changes made directly on each. The repo held the Drizzle table definitions but no migrations, RLS policies, database functions or triggers, so nothing could rebuild the database. Security tests and Supabase's advisors need a database built from the repo, without writing to dev or touching prod.

Schema changes now go through Drizzle migrations in `db/migrations`. The first migration is a schema-only snapshot of production: tables, RLS policies, database functions, triggers on `auth.users` and storage policies, with no rows. It is marked as already applied on both prod and dev. RLS policies live in `db/schema` using Drizzle's `pgPolicy` and Supabase role helpers. Functions and triggers are hand-written SQL migrations (`drizzle-kit generate --custom`). CI builds a throwaway local Supabase from these migrations on every run, and deletes it when the job ends.

## Considered options

- **Supabase CLI migrations** (`supabase db pull` / `db diff`) capture functions, triggers and storage policies natively. Rejected because Drizzle already owns the table definitions and queries, and two migration tools would have to agree on the same schema.
- **Running advisors against the hosted database only.** Rejected because it puts an account-wide Supabase token in GitHub and still can't run RLS tests.

## Consequences

- Dev is intentionally not synced with prod. The baseline is prod's schema, so a later migration can clash with something that exists only on dev. Fix those by hand on dev.
- Migrations are applied by hand, per environment, with `drizzle-kit migrate` and that environment's `DATABASE_URL`. GitHub holds no database credentials, so CI cannot apply migrations or detect drift.
- A change made directly in a Supabase dashboard is invisible to CI until it is written as a migration. CI then tests a schema that differs from the real one.
