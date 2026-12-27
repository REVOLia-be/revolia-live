#!/usr/bin/env bash
# Teste les migrations sur une base Postgres locale jetable.
# Usage : bash supabase/tests/lancer_tests.sh   (Postgres 16 local requis)
set -euo pipefail
cd "$(dirname "$0")"
BASE=revolia_live_test
dropdb --if-exists "$BASE" && createdb "$BASE"
psql -q -v ON_ERROR_STOP=1 -d "$BASE" -f 00_simulation_supabase.sql
for f in ../migrations/*.sql; do
  # pg_cron n'existe pas en local : on saute la planification
  sed -e '/pg_cron/d' -e '/cron.schedule/d' "$f" | psql -q -v ON_ERROR_STOP=1 -d "$BASE"
done
# Même protection qu'en ligne, si l'extension pg-safeupdate est installée sur cet ordinateur.
if [ -e "$(pg_config --pkglibdir 2>/dev/null)/safeupdate.so" ]; then
  psql -q -d "$BASE" -c "alter database $BASE set session_preload_libraries = 'safeupdate'"
  echo "Protection « where obligatoire » active, comme en ligne."
fi
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 05_where_obligatoire.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 10_scenario.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 20_vue_participant.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 30_admin.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 40_photos.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 50_ateliers.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 60_code_permanent_reponses_multiples.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 70_rapport_email.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 80_precedente_competition.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 90_chartes.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 95_logo_organisateur.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 97_sondages.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 97b_exercices.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 97c_cartes_idees.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 98_regie.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 98b_erreur_deux_votes.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 98c_ordre_estimer.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 98d_diapos.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 98e_vocabulaire.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 98f_archiver_effacer.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 98g_ajouter_du_temps.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 98h_apres_session.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99_suivi_client.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99b_suivi_emails.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99c_suivi_contacts.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99d_suivi_formateurs.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99e_suivi_formateurs_changements.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99f_suivi_agenda.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99g_suivi_agenda_formateurs.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99h_suivi_disponibilites.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99i_accueil_formateurs.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99j_suivi_participants.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99k_suivi_lien_inscription.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99l_suivi_emails_participants.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99n_admin_ia.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99m_suivi_changement_responsable.sql
psql -v ON_ERROR_STOP=1 -d "$BASE" -f 99o_admin_ia_demandes.sql
echo "✅ Tous les tests SQL sont passés."
