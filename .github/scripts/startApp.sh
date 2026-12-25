#!/usr/bin/env bash
# Builds the app and serves it on localhost:3000 for the ZAP and Nuclei scans.
# Run after scripts/localSupabase.sh, on a CI runner only: it edits /etc/hosts.
set -euo pipefail

# The app calls these on a visitor's behalf (/ingest and game search). Scan
# traffic must not reach them.
echo "127.0.0.1 us.i.posthog.com us-assets.i.posthog.com boardgamegeek.com" |
  sudo tee -a /etc/hosts >/dev/null

yarn build
nohup yarn start >"$RUNNER_TEMP/app.log" 2>&1 &

if ! curl --silent --fail --output /dev/null --retry 30 --retry-delay 2 \
  --retry-connrefused http://localhost:3000/faq; then
  cat "$RUNNER_TEMP/app.log"
  exit 1
fi
