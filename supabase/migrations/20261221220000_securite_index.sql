-- =============================================================================
-- Suites du Security / Performance Advisor de Supabase (21/12/2026)
--
-- 1. Ménage de sécurité : deux fonctions internes ne sont plus appelables
--    depuis l'extérieur (/rest/v1/rpc/...). Elles restent utilisées par la base :
--    - liens_suivi_valides()   : utilisée dans les contrôles des tables
--                                parametres_generaux et reglages_quiz, modifiées
--                                uniquement par des fonctions admin (droits du
--                                propriétaire) ;
--    - verifier_charte_quiz()  : déclencheur ; un déclencheur s'exécute sans
--                                que l'utilisateur ait le droit EXECUTE.
--    generer_code() reste ouverte aux connectés : c'est la valeur par défaut de
--    quiz.code, calculée avec les droits du formateur qui crée un quiz.
--    Les autres alertes « fonction exécutable » sont voulues : chaque fonction
--    vérifie elle-même qui l'appelle.
--
-- 2. Performance : un index pour chaque clé étrangère qui n'en avait pas
--    (recherches par participant, par quiz…, et suppression en cascade lors de
--    la purge des sessions expirées).
-- =============================================================================

revoke execute on function public.liens_suivi_valides(jsonb) from public, anon, authenticated;
revoke execute on function public.verifier_charte_quiz() from public, anon, authenticated;

create index if not exists mentions_participant_id_idx on public.mentions (participant_id);
create index if not exists participants_table_id_idx on public.participants (table_id);
create index if not exists progression_atelier_participant_id_idx on public.progression_atelier (participant_id);
create index if not exists rendus_atelier_participant_id_idx on public.rendus_atelier (participant_id);
create index if not exists reponses_participant_id_idx on public.reponses (participant_id);
create index if not exists sessions_question_courante_id_idx on public.sessions (question_courante_id);
create index if not exists sessions_quiz_id_idx on public.sessions (quiz_id);
create index if not exists sessions_rendu_projete_id_idx on public.sessions (rendu_projete_id);
create index if not exists sessions_seance_id_idx on public.sessions (seance_id);
create index if not exists suivi_demandes_lien_contact_id_idx on public.suivi_demandes_lien (contact_id);
create index if not exists suivi_seances_contact_id_idx on public.suivi_seances (contact_id);
