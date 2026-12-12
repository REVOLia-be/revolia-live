-- Régie : commande de pilotage gardée par l'étape vue à l'écran (piloter_session).
-- S'appuie sur les aides de 80_precedente_competition.sql (test.devenir, test.s, test.qid, test.ordre_courant)
-- et de 60_code_permanent_reponses_multiples.sql (test.doit_echouer_code).
-- Commande dépassée : code 55000 + indice « etape_depassee » (vérifié par test.depassee).
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

\set uF '00000000-0000-0000-0000-00000000000f'
\set uA '00000000-0000-0000-0000-00000000000a'
\set uAutre '00000000-0000-0000-0000-00000000a8ee'
\set qz '98000000-0000-0000-0000-000000000001'

create function test.etape(p_session uuid) returns text language sql stable security definer as $$
  select public.etape_session(s) from public.sessions s where s.id = p_session $$;
grant execute on function test.etape(uuid) to authenticated;
create function test.depassee(sql text) returns void language plpgsql as $$
declare indice text;
begin
  execute sql;
  raise exception 'ÉCHEC : aurait dû être refusée → %', sql;
exception when others then
  get stacked diagnostics indice = pg_exception_hint;
  if sqlerrm like 'ÉCHEC%' or sqlstate <> '55000' or coalesce(indice, '') <> 'etape_depassee' then
    raise exception 'ÉCHEC : % → % % (%)', sql, sqlstate, sqlerrm, indice;
  end if;
end $$;
grant execute on function test.depassee(text) to authenticated;

-- ===== Préparation : 3 questions, un participant =====
call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre) values (:'qz', auth.uid(), 'Quiz régie');
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse, duree_secondes) values
  (:'qz', 1, 'qcm', 'Q1', '{A,B}', 0, 30),
  (:'qz', 2, 'qcm', 'Q2', '{A,B}', 1, 30),
  (:'qz', 3, 'qcm', 'Q3', '{A,B}', 0, 30);
select set_config('test.s', public.lancer_session(:'qz')->>'session_id', false);
select set_config('test.code', (select code from public.sessions where id = test.s()), false);
call test.devenir(:'uA'); select public.rejoindre_session(current_setting('test.code'), 'Alice');

-- ===== Droits =====
call test.devenir(:'uA');
select test.doit_echouer_code(format('select public.piloter_session(%L, %L, null)', test.s(), 'ouvrir_question'), '42501');
call test.devenir(:'uAutre');
select test.doit_echouer_code(format('select public.piloter_session(%L, %L, null)', test.s(), 'ouvrir_question'), '42501');
reset role;
select test.verifier((select etat = 'attente' from public.sessions where id = test.s()), 'participant et autre formateur : refusés, rien ne bouge');

-- ===== Démarrer : l'étape attendue est « attente: » =====
call test.devenir(:'uF');
select test.verifier(test.etape(test.s()) = 'attente:', 'étape initiale = attente:');
select test.doit_echouer_code(format('select public.piloter_session(%L, %L, %L)', test.s(), 'nimporte', 'attente:'), '22023');
select from public.piloter_session(test.s(), 'ouvrir_question', 'attente:');
select test.verifier(test.ordre_courant(test.s()) = 1, 'première question ouverte');

-- Double clic / deuxième régie restée sur « attente » : refusé, pas de saut à Q2
select test.depassee(format('select public.piloter_session(%L, %L, %L)', test.s(), 'ouvrir_question', 'attente:'));
select test.verifier(test.ordre_courant(test.s()) = 1, 'commande obsolète : toujours Q1 (aucun saut)');

-- Réponse d'Alice, puis fermeture
call test.devenir(:'uA'); select public.repondre(test.qid(test.s(), 1), '0');
call test.devenir(:'uF');
select set_config('test.e1', test.etape(test.s()), false);
select from public.piloter_session(test.s(), 'fermer_question', current_setting('test.e1'));
select test.verifier((select etat = 'resultats' from public.sessions where id = test.s()), 'Q1 fermée : résultats');
-- Fin de compte à rebours vue par une deuxième régie : déjà fermée → refusée, rien ne change
select test.depassee(format('select public.piloter_session(%L, %L, %L)', test.s(), 'fermer_question', current_setting('test.e1')));
select test.verifier((select count(*) = 1 from public.reponses where question_id = test.qid(test.s(), 1)), 'réponses conservées');

-- ===== Question suivante : un seul saut même si deux écrans cliquent =====
select set_config('test.e2', test.etape(test.s()), false);
select from public.piloter_session(test.s(), 'ouvrir_question', current_setting('test.e2'));
select test.depassee(format('select public.piloter_session(%L, %L, %L)', test.s(), 'ouvrir_question', current_setting('test.e2')));
select test.verifier(test.ordre_courant(test.s()) = 2, 'deux « Question suivante » sur la même étape : Q2 seulement');

-- « Voir les résultats maintenant » parti d'un écran resté sur Q1 : ne ferme pas Q2
select test.depassee(format('select public.piloter_session(%L, %L, %L)', test.s(), 'fermer_question', current_setting('test.e1')));
select test.verifier((select etat = 'question' from public.sessions where id = test.s()), 'Q2 reste ouverte');

-- ===== Retour en arrière : un seul pas =====
select set_config('test.e3', test.etape(test.s()), false);
select from public.piloter_session(test.s(), 'revenir_question_precedente', current_setting('test.e3'));
select test.depassee(format('select public.piloter_session(%L, %L, %L)', test.s(), 'revenir_question_precedente', current_setting('test.e3')));
select test.verifier(test.ordre_courant(test.s()) = 1 and (select etat = 'resultats' from public.sessions where id = test.s()), 'retour : résultats de Q1, un seul pas');

-- Sans étape (ancien usage) : la commande passe comme avant
select from public.piloter_session(test.s(), 'ouvrir_question', null);
select test.verifier(test.ordre_courant(test.s()) = 2, 'sans étape : comportement historique');

-- ===== Bilan, fin =====
select from public.piloter_session(test.s(), 'passer_au_bilan', test.etape(test.s()));
select test.verifier((select etat = 'bilan' from public.sessions where id = test.s()), 'bilan');
select set_config('test.e4', test.etape(test.s()), false);
select from public.piloter_session(test.s(), 'terminer_session', current_setting('test.e4'));
select test.verifier((select etat = 'terminee' from public.sessions where id = test.s()), 'terminée');

-- Session terminée : aucune commande ne la relance
select test.depassee(format('select public.piloter_session(%L, %L, %L)', test.s(), 'terminer_session', current_setting('test.e4')));
select test.doit_echouer_code(format('select public.piloter_session(%L, %L, %L)', test.s(), 'ouvrir_question', test.etape(test.s())), '55000');
select test.doit_echouer_code(format('select public.piloter_session(%L, %L, null)', test.s(), 'ouvrir_question'), '55000');
select test.verifier((select etat = 'terminee' from public.sessions where id = test.s()), 'session terminée : jamais relancée');

-- Lecture : etat_session ne change pas (la projection et la régie lisent la même chose)
select test.verifier(public.etat_session(test.s())->>'etat' = 'terminee', 'etat_session inchangé');
reset role;
