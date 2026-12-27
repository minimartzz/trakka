#!/usr/bin/env bash
# Starts a local Supabase, builds it from db/migrations and seeds it. Used by
# CI and locally; needs Docker, and no dev or prod credentials.
# Usage: bash scripts/localSupabase.sh <env file to write>
set -euo pipefail

env_file=${1:?usage: bash scripts/localSupabase.sh <env file to write>}
if [ "$(basename "$env_file")" = .env.local ] && [ -e "$env_file" ]; then
  echo "Refusing to overwrite $env_file. Write somewhere else, e.g. supabase/.temp/local.env" >&2
  exit 1
fi

yarn supabase start \
  -x studio,imgproxy,edge-runtime,logflare,vector,mailpit,postgres-meta,supavisor,realtime

yarn supabase status -o env \
  --override-name db.url=DATABASE_URL \
  --override-name api.url=NEXT_PUBLIC_SUPABASE_URL \
  --override-name auth.publishable_key=NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY \
  --override-name auth.secret_key=SUPABASE_SECRET_KEY >"$env_file"
# The landing page ids are the seeded SuperAdmin and Tribe A
cat >>"$env_file" <<'ENV'
NEXT_PUBLIC_SUPABASE_HEADER=127.0.0.1
NEXT_PUBLIC_BASE_URL=http://localhost:3000
LANDING_PAGE_RECENT_GAMES_ID=1
LANDING_PAGE_TRIBE_ID=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa
ENV

set -a
. "$env_file"
set +a

yarn drizzle-kit migrate
yarn tsx scripts/seed.ts
