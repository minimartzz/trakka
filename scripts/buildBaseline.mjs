// Turns prod's schema dump into the first Drizzle migration and prints the SQL
// that marks it as already applied. Reads and writes local files only.
// Usage: node scripts/buildBaseline.mjs <prod-schema.sql> <prod-extras.sql>
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [schemaFile, extrasFile] = process.argv.slice(2);
const folder = "db/migrations";

// `drizzle-kit generate --name baseline` has to run first: it writes the
// journal entry and the snapshot later migrations are compared against.
const { entries } = JSON.parse(readFileSync(`${folder}/meta/_journal.json`, "utf8"));
if (entries.length !== 1 || !entries[0].tag.endsWith("_baseline")) {
  throw new Error("The baseline must be the only migration");
}
const [{ tag, when }] = entries;

const migration = `-- Prod's schema when migrations were introduced (docs/adr/0004). No rows.

-- A fresh local stack grants these by default. Without the revokes it would
-- allow more than prod does, and the RLS tests would prove nothing.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;

${readFileSync(schemaFile, "utf8").trim()}

-- The dump empties search_path, which would break everything after it
RESET ALL;

${readFileSync(extrasFile, "utf8").trim()}
`;
writeFileSync(`${folder}/${tag}.sql`, migration);

const hash = createHash("sha256").update(migration).digest("hex");
console.log(`Wrote ${folder}/${tag}.sql

Once the baseline is final, run this in the SQL Editor of prod and of dev:

create schema if not exists drizzle;
create table if not exists drizzle.__drizzle_migrations (
  id serial primary key,
  hash text not null,
  created_at bigint
);
insert into drizzle.__drizzle_migrations (hash, created_at)
select '${hash}', ${when}
where not exists (select 1 from drizzle.__drizzle_migrations);`);
