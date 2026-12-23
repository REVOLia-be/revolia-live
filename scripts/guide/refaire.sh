#!/usr/bin/env bash
# Refait les captures du guide : base locale, faux Supabase, site local, puis captures.mjs. Rien ne touche la production.
# Besoins : PostgreSQL démarré (utilisateur postgres, mot de passe « banc »), PostgREST, et les paquets pg, ws, jsonwebtoken, playwright.
#   OUTILS=dossier contenant node_modules (hors dépôt)   POSTGREST=chemin du programme   SORTIE=dossier des images
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"; DEPOT="$ICI/../.."
OUTILS="${OUTILS:?Indique OUTILS=dossier contenant node_modules (pg, ws, jsonwebtoken, playwright)}"
T="$(mktemp -d)"; trap 'kill $(jobs -p) 2>/dev/null || true; rm -rf "$T"' EXIT
"$ICI/preparer.sh"
cp "$ICI"/*.mjs "$T"/ && ln -s "$(realpath "$OUTILS")/node_modules" "$T/node_modules"
cat > "$T/postgrest.conf" <<C
db-uri = "postgres://authenticator:banc@127.0.0.1:5432/revolia_guide"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "secret-du-banc-de-demonstration-revolia-live-32c"
server-port = 3000
C
"${POSTGREST:-postgrest}" "$T/postgrest.conf" > "$T/postgrest.log" 2>&1 &
node "$T/serveur.mjs" > "$T/serveur.log" 2>&1 &
(cd "$DEPOT" && VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=local __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=quiz.revolia.be \
  exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort) > "$T/vite.log" 2>&1 &
for _ in $(seq 60); do curl -sf -o /dev/null http://127.0.0.1:5173/ && curl -sf -o /dev/null http://127.0.0.1:3000/ && break; sleep 1; done
node "$T/captures.mjs" "$@"
