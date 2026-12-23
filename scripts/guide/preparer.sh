#!/usr/bin/env bash
# Base locale jetable pour les captures du guide : schéma du dépôt + données FICTIVES (exemple.sql).
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"; DEPOT="$ICI/../../supabase"; BASE=revolia_guide
export PGOPTIONS='-c client_min_messages=warning'
dropdb --if-exists --force "$BASE" && createdb "$BASE"
psql -q -v ON_ERROR_STOP=1 -d "$BASE" -f "$DEPOT/tests/00_simulation_supabase.sql"
for f in "$DEPOT"/migrations/*.sql; do
  sed -e '/pg_cron/d' -e '/cron.schedule/d' "$f" | psql -q -v ON_ERROR_STOP=1 -d "$BASE"
done
psql -q -v ON_ERROR_STOP=1 -d "$BASE" -f "$ICI/exemple.sql"
