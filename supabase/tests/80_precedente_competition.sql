-- Question précédente + mode compétition (spec A et B).
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

-- Aides de test : changer d'identité (puis rôle « authenticated »), retrouver une question par son ordre.
create procedure test.devenir(u uuid) language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, false);
  reset role;
  set role authenticated;
end $$;
grant execute on procedure test.devenir(uuid) to authenticated;
create function test.s() returns uuid language sql stable as $$ select current_setting('test.s')::uuid $$;
create function test.qid(p_session uuid, p_ordre int) returns uuid language sql stable security definer as $$
  select id from public.questions_session where session_id = p_session and ordre = p_ordre $$;
grant execute on function test.s(), test.qid(uuid, int) to authenticated;
create function test.ordre_courant(p_session uuid) returns int language sql stable security definer as $$
  select q.ordre from public.sessions s join public.questions_session q on q.id = s.question_courante_id where s.id = p_session $$;
grant execute on function test.ordre_courant(uuid) to authenticated;

\set uF  '00000000-0000-0000-0000-00000000000f'
\set uA  '00000000-0000-0000-0000-00000000000a'
\set uB  '00000000-0000-0000-0000-00000000000b'
\set uC  '00000000-0000-0000-0000-00000000000c'
\set uP1 '00000000-0000-0000-0000-00000000a801'

insert into auth.users (id, email, is_anonymous) values
  (:'uA', null, true), (:'uB', null, true), (:'uC', null, true),
  (:'uP1', null, true),
  ('00000000-0000-0000-0000-00000000a802', null, true), ('00000000-0000-0000-0000-00000000a803', null, true),
  ('00000000-0000-0000-0000-00000000a804', null, true), ('00000000-0000-0000-0000-00000000a805', null, true),
  ('00000000-0000-0000-0000-00000000a806', null, true),
  ('00000000-0000-0000-0000-00000000a8ee', 'autre.formateur@exemple.be', false)
on conflict do nothing;
insert into public.formateurs (id, email) values ('00000000-0000-0000-0000-00000000a8ee', 'autre.formateur@exemple.be')
on conflict do nothing;

-- ===== Préparation : quiz de 6 questions, mode compétition =====
call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre) values ('80000000-0000-0000-0000-000000000001', auth.uid(), 'Quiz compétition');
select test.verifier((select mode_competition = false from public.quiz where id = '80000000-0000-0000-0000-000000000001'), 'un quiz est coopératif par défaut');
insert into public.questions (id, quiz_id, ordre, type, enonce, choix, bonne_reponse, bonnes_reponses, duree_secondes, annoncer_nombre) values
  ('80000000-0000-0000-0000-0000000000a1', '80000000-0000-0000-0000-000000000001', 1, 'qcm', 'Q1', '{A,B,C}', 1, null, 30, true),
  ('80000000-0000-0000-0000-0000000000a2', '80000000-0000-0000-0000-000000000001', 2, 'qcm_multiple', 'Q2', '{A,B,C,D}', null, '{0,2}', 30, false);
insert into public.questions (id, quiz_id, ordre, type, enonce) values
  ('80000000-0000-0000-0000-0000000000a3', '80000000-0000-0000-0000-000000000001', 3, 'echelle', 'Q3');
insert into public.questions (id, quiz_id, ordre, type, enonce, max_reponses) values
  ('80000000-0000-0000-0000-0000000000a4', '80000000-0000-0000-0000-000000000001', 4, 'ouverte', 'Q4', 3),
  ('80000000-0000-0000-0000-0000000000a5', '80000000-0000-0000-0000-000000000001', 5, 'atelier', 'Q5 atelier', 1);
insert into public.questions (id, quiz_id, ordre, type, enonce, choix, bonne_reponse, duree_secondes) values
  ('80000000-0000-0000-0000-0000000000a6', '80000000-0000-0000-0000-000000000001', 6, 'qcm', 'Q6', '{A,B}', 0, 30);
insert into public.etapes_atelier (id, question_id, ordre, titre, rendu_attendu) values
  ('80000000-0000-0000-0000-0000000000b1', '80000000-0000-0000-0000-0000000000a5', 1, 'Lire', false),
  ('80000000-0000-0000-0000-0000000000b2', '80000000-0000-0000-0000-0000000000a5', 2, 'Rendre', true);

-- Le propriétaire règle le mode compétition ; un autre formateur ne peut pas
update public.quiz set mode_competition = true where id = '80000000-0000-0000-0000-000000000001';
select test.verifier((select mode_competition from public.quiz where id = '80000000-0000-0000-0000-000000000001'), 'le propriétaire active le mode compétition');
call test.devenir('00000000-0000-0000-0000-00000000a8ee');
update public.quiz set mode_competition = false where id = '80000000-0000-0000-0000-000000000001';
call test.devenir(:'uF');
select test.verifier((select mode_competition from public.quiz where id = '80000000-0000-0000-0000-000000000001'), 'un autre formateur ne peut pas le modifier');

select set_config('test.s', public.lancer_session('80000000-0000-0000-0000-000000000001')->>'session_id', false);
select test.verifier((select mode_competition and affichage = 'resultats' from public.sessions where id = test.s()), 'la session copie mode_competition (affichage = resultats)');
-- Figé : changer le quiz ensuite ne touche pas la session
update public.quiz set mode_competition = false where id = '80000000-0000-0000-0000-000000000001';
select test.verifier((select mode_competition from public.sessions where id = test.s()), 'mode_competition figé dans la session');
update public.quiz set mode_competition = true where id = '80000000-0000-0000-0000-000000000001';
select set_config('test.code', (select code from public.quiz where id = '80000000-0000-0000-0000-000000000001'), false);

-- ===== Participants : Alice, Bob, Chloé, P1 (par RPC) + P2..P6 (insérés) =====
call test.devenir(:'uA'); select public.rejoindre_session(current_setting('test.code'), 'Alice');
call test.devenir(:'uB'); select public.rejoindre_session(current_setting('test.code'), 'Bob');
call test.devenir(:'uC'); select public.rejoindre_session(current_setting('test.code'), 'Chloé');
call test.devenir(:'uP1'); select public.rejoindre_session(current_setting('test.code'), 'P1');
reset role;
insert into public.participants (session_id, utilisateur_id, pseudo)
  select test.s(), ('00000000-0000-0000-0000-00000000a80' || n)::uuid, 'P' || n from generate_series(2, 6) n;
select set_config('test.pa', (select id::text from public.participants where pseudo = 'Alice' and session_id = test.s()), false);
select set_config('test.pb', (select id::text from public.participants where pseudo = 'Bob' and session_id = test.s()), false);
select set_config('test.pp1', (select id::text from public.participants where pseudo = 'P1' and session_id = test.s()), false);

-- ===== Avant toute question : erreurs de « revenir » =====
call test.devenir(:'uF');
select test.doit_echouer(format('select public.revenir_question_precedente(%L)', test.s()), 'Impossible de revenir en arrière maintenant.');
select test.doit_echouer(format('select public.afficher_classement(%L, true)', test.s()), 'avec les résultats');
select test.verifier((public.etat_session(test.s())->>'a_question_precedente')::boolean = false, 'attente : a_question_precedente faux');

-- ===== Q1 : barème QCM =====
select public.ouvrir_question(test.s());
select test.verifier(test.ordre_courant(test.s()) = 1, 'Q1 ouverte');
select test.verifier(public.etat_session(test.s())->'competition'->>'affichage' = 'resultats', 'competition.affichage = resultats');
select test.verifier((public.etat_session(test.s())->'competition'->>'nb_classes')::int = 9, 'nb_classes = 9 participants');
select test.verifier(jsonb_array_length(public.etat_session(test.s())->'competition'->'top') = 0, 'aucun point : personne n''est affiché');
select test.verifier(public.etat_session(test.s())->'mon_classement' is null, 'le formateur n''a pas de mon_classement');
select test.verifier((public.etat_session(test.s())->>'a_question_precedente')::boolean = false, 'Q1 ouverte : pas de précédente');

call test.devenir(:'uA'); select public.repondre(test.qid(test.s(), 1), '1');                  -- juste, vite
call test.devenir(:'uB'); select public.repondre(test.qid(test.s(), 1), '0');                  -- faux
reset role;
update public.questions_session set ouverte_le = now() - interval '20 seconds' where id = test.qid(test.s(), 1);
update public.sessions set fin_reponses_le = now() + interval '10 seconds' where id = test.s();
call test.devenir(:'uC'); select public.repondre(test.qid(test.s(), 1), '1');                  -- juste, à 20 s sur 30
reset role;
update public.questions_session set ouverte_le = now() - interval '40 seconds' where id = test.qid(test.s(), 1);
update public.sessions set fin_reponses_le = now() + interval '1 second' where id = test.s();
call test.devenir(:'uP1'); select public.repondre(test.qid(test.s(), 1), '1');                 -- juste, très lent (borné à 500)
reset role;
select test.verifier((select bool_and(points = 0) from public.reponses where question_id = test.qid(test.s(), 1)), 'pendant la question : tous les points valent 0 (rien ne trahit la bonne réponse)');


-- Pendant la question, rien ne trahit la bonne réponse
call test.devenir(:'uA');
select test.verifier((public.etat_session(test.s())->'mon_classement'->>'score')::int = 0
                     and public.etat_session(test.s())->'mon_classement'->'points_derniere_question' = 'null'::jsonb, 'pendant la question : score 0 et points_derniere_question null');
select test.verifier(jsonb_array_length(public.etat_session(test.s())->'competition'->'top') = 0, 'pendant la question : le top ne compte pas la question ouverte');
call test.devenir(:'uF');
select public.fermer_question(test.s());
reset role;
select test.verifier((select points >= 990 from public.reponses where question_id = test.qid(test.s(), 1) and participant_id = current_setting('test.pa')::uuid), 'bonne réponse rapide : ~1000 points, calculés à la fermeture');
select test.verifier((select points between 660 and 668 from public.reponses where question_id = test.qid(test.s(), 1) and participant_id = (select id from public.participants where pseudo = 'Chloé' and session_id = test.s())), 'bonne réponse à 20 s sur 30 : ~667 points');
select test.verifier((select points = 500 from public.reponses where question_id = test.qid(test.s(), 1) and participant_id = current_setting('test.pp1')::uuid), 'bonne réponse très lente : 500 (borné)');
select test.verifier((select points = 0 from public.reponses where question_id = test.qid(test.s(), 1) and participant_id = current_setting('test.pb')::uuid), 'mauvaise réponse : 0');
call test.devenir(:'uF');

-- ===== Q1 fermée : classement, ex æquo, confidentialité =====
select test.verifier((public.etat_session(test.s())->'competition'->'top'->0->>'pseudo') = 'Alice'
                     and (public.etat_session(test.s())->'competition'->'top'->0->>'score')::int >= 990
                     and (public.etat_session(test.s())->'competition'->'top'->0->>'rang')::int = 1, 'top : Alice 1re');
select test.verifier((select array_agg(x->>'rang' order by ord) from jsonb_array_elements(public.etat_session(test.s())->'competition'->'top') with ordinality t(x, ord)) = array['1','2','3'],
                     'neuf participants : trois premières places, sans les scores de 0');
select test.verifier((select count(*) from jsonb_array_elements(public.etat_session(test.s())->'competition'->'top') x
                      where (select array_agg(k order by k) from jsonb_object_keys(x) k) = array['pseudo','rang','score']) = 3,
                     'top : uniquement rang, pseudo et score (pas de participant_id)');
call test.devenir(:'uB');
select test.verifier((public.etat_session(test.s())->'mon_classement'->>'rang')::int = 4
                     and (public.etat_session(test.s())->'mon_classement'->>'score')::int = 0
                     and (public.etat_session(test.s())->'mon_classement'->>'nb_classes')::int = 9
                     and (public.etat_session(test.s())->'mon_classement'->>'points_derniere_question')::int = 0, 'Bob : score 0, rang 4 sur 9 (ex æquo), 0 point cette fois');
call test.devenir(:'uA');
select test.verifier((public.etat_session(test.s())->'mon_classement'->>'rang')::int = 1
                     and (public.etat_session(test.s())->'mon_classement'->>'points_derniere_question')::int >= 990, 'Alice : rang 1, points_derniere_question ~1000');
select test.verifier(public.etat_session(test.s())::text not like '%' || current_setting('test.pb') || '%'
                     and public.etat_session(test.s())::text not like '%' || current_setting('test.pp1') || '%', 'Alice ne voit l''identifiant d''aucun autre participant');
select test.verifier((select count(*) from public.reponses where session_id = test.s()) = 1
                     and (select count(*) from public.reponses where session_id = test.s() and participant_id <> current_setting('test.pa')::uuid) = 0, 'Alice ne lit que sa propre réponse (donc ses propres points)');
select test.doit_echouer(format('select public.afficher_classement(%L, true)', test.s()), 'Tu n''animes pas cette session.');
select test.doit_echouer(format('select public.revenir_question_precedente(%L)', test.s()), 'Tu n''animes pas cette session.');
call test.devenir('00000000-0000-0000-0000-00000000a8ee');
select test.doit_echouer(format('select public.revenir_question_precedente(%L)', test.s()), 'Tu n''animes pas cette session.');
select test.doit_echouer(format('select public.afficher_classement(%L, true)', test.s()), 'Tu n''animes pas cette session.');
call test.devenir(:'uF');
select test.verifier((public.etat_session(test.s())->>'a_question_precedente')::boolean = false, 'Q1 : pas de question précédente');
select test.doit_echouer(format('select public.revenir_question_precedente(%L)', test.s()), 'Il n''y a pas de question précédente.');

-- ===== Afficher le classement =====
select test.verifier(public.afficher_classement(test.s(), true)->'competition'->>'affichage' = 'classement', 'afficher_classement(true)');
call test.devenir(:'uA');
select test.verifier(public.etat_session(test.s())->'competition'->>'affichage' = 'classement', 'le participant voit l''affichage classement');
call test.devenir(:'uF');
select test.verifier(public.afficher_classement(test.s(), false)->'competition'->>'affichage' = 'resultats', 'afficher_classement(false)');
select public.afficher_classement(test.s(), true);

-- ===== Q2 : QCM multiple exact ; l'ouverture remet « résultats » =====
select public.ouvrir_question(test.s());
select test.verifier(test.ordre_courant(test.s()) = 2 and public.etat_session(test.s())->'competition'->>'affichage' = 'resultats', 'ouvrir_question remet affichage = resultats');
select test.doit_echouer(format('select public.afficher_classement(%L, true)', test.s()), 'avec les résultats');
call test.devenir(:'uA'); select public.repondre(test.qid(test.s(), 2), '[2,0]');
call test.devenir(:'uB'); select public.repondre(test.qid(test.s(), 2), '[0]');            -- partiel
call test.devenir(:'uC'); select public.repondre(test.qid(test.s(), 2), '[0,1,2]');        -- une mauvaise en plus
call test.devenir(:'uP1'); select public.repondre(test.qid(test.s(), 2), '[0,2]');
reset role;
select test.verifier((select bool_and(points = 0) from public.reponses where question_id = test.qid(test.s(), 2)), 'QCM multiple : 0 point tant que la question est ouverte');
call test.devenir(:'uF');
select public.fermer_question(test.s());
reset role;
select test.verifier((select points >= 990 from public.reponses where question_id = test.qid(test.s(), 2) and participant_id = current_setting('test.pa')::uuid), 'QCM multiple exact : ~1000');
select test.verifier((select points = 0 from public.reponses where question_id = test.qid(test.s(), 2) and participant_id = current_setting('test.pb')::uuid), 'QCM multiple partiel : 0');
select test.verifier((select points = 0 from public.reponses where question_id = test.qid(test.s(), 2) and participant_id <> current_setting('test.pa')::uuid and participant_id <> current_setting('test.pp1')::uuid
                        and participant_id <> current_setting('test.pb')::uuid), 'QCM multiple avec une mauvaise en trop : 0');
call test.devenir(:'uF');
select test.verifier((public.etat_session(test.s())->'competition'->'top'->0->>'pseudo') = 'Alice'
                     and (public.etat_session(test.s())->'competition'->'top'->0->>'score')::int >= 1980, 'Q2 : Alice cumule');
select test.verifier((public.etat_session(test.s())->>'a_question_precedente')::boolean, 'Q2 : une question précédente existe');

-- ===== Q3 échelle : 100 points de participation =====
select public.ouvrir_question(test.s());
call test.devenir(:'uA'); select public.repondre(test.qid(test.s(), 3), '3');
call test.devenir(:'uB'); select public.repondre(test.qid(test.s(), 3), '4');
call test.devenir(:'uF');
select public.fermer_question(test.s());
reset role;
select test.verifier((select count(*) = 2 and bool_and(points = 100) from public.reponses where question_id = test.qid(test.s(), 3)), 'échelle : 100 points de participation');

-- ===== Q4 ouverte à 3 réponses : participation comptée une seule fois =====
call test.devenir(:'uF');
select public.ouvrir_question(test.s());
call test.devenir(:'uA');
select public.repondre(test.qid(test.s(), 4), '"un"'); select public.repondre(test.qid(test.s(), 4), '"deux"'); select public.repondre(test.qid(test.s(), 4), '"trois"');
call test.devenir(:'uB'); select public.repondre(test.qid(test.s(), 4), '"un"');
call test.devenir(:'uF');
select public.fermer_question(test.s());
reset role;
select test.verifier((select sum(points) = 100 and count(*) = 3 from public.reponses where question_id = test.qid(test.s(), 4) and participant_id = current_setting('test.pa')::uuid), 'ouverte à 3 réponses : 100 points une seule fois');
call test.devenir(:'uA');
select test.verifier((public.etat_session(test.s())->'mon_classement'->>'points_derniere_question')::int = 100, 'points_derniere_question = 100 (pas 300)');
call test.devenir(:'uF');
select set_config('test.nb_reponses', (select count(*)::text from public.reponses where session_id = test.s()), false);
select set_config('test.jauge', public.etat_session(test.s())->>'jauge', false);
select set_config('test.top', (public.etat_session(test.s())->'competition'->'top')::text, false);

-- ===== Q5 atelier : 0 point ; retour depuis l'atelier ouvert =====
select public.ouvrir_question(test.s());
select set_config('test.q5', test.qid(test.s(), 5)::text, false);
select set_config('test.e2', (select id::text from public.etapes_session where question_id = test.qid(test.s(), 5) and ordre = 2), false);
call test.devenir(:'uA');
select public.atelier_aller_a(current_setting('test.q5')::uuid, 2);
select public.atelier_rendre(current_setting('test.e2')::uuid, 'Mon rendu');
call test.devenir(:'uF');
select public.projeter_rendu(test.s(), (select id from public.rendus_atelier where session_id = test.s() limit 1));
select test.verifier((select count(*) from public.progression_atelier where session_id = test.s()) = 1
                     and (select count(*) from public.rendus_atelier where session_id = test.s()) = 1
                     and (select rendu_projete_id is not null from public.sessions where id = test.s()), 'atelier ouvert : progression, rendu et projection présents');
select test.verifier((public.etat_session(test.s())->>'a_question_precedente')::boolean, 'atelier ouvert : une précédente existe');
select test.verifier((public.etat_session(test.s())->'competition'->'top')::text = current_setting('test.top'), 'atelier : aucun point (le top ne bouge pas)');
select test.verifier(public.revenir_question_precedente(test.s())->>'etat' = 'resultats', 'revenir depuis l''atelier ouvert');
select test.verifier(test.ordre_courant(test.s()) = 4, 'on affiche les résultats de Q4');
select test.verifier((select count(*) from public.progression_atelier where session_id = test.s()) = 0
                     and (select count(*) from public.rendus_atelier where session_id = test.s()) = 0
                     and (select rendu_projete_id is null and fin_reponses_le is null and affichage = 'resultats' from public.sessions where id = test.s()), 'progression, rendus, projection et fin_reponses_le effacés');
select test.verifier((select ouverte_le is null and fermee_le is null from public.questions_session where id = current_setting('test.q5')::uuid), 'atelier annulé : ouverte_le et fermee_le remis à null');
select test.verifier((select count(*) from public.etapes_session where question_id = current_setting('test.q5')::uuid) = 2, 'les étapes de l''atelier sont conservées');
select test.verifier((select count(*) from public.reponses where session_id = test.s()) = current_setting('test.nb_reponses')::int
                     and public.etat_session(test.s())->>'jauge' = current_setting('test.jauge'), 'réponses, points et jauge des questions fermées intacts');
select test.verifier((public.etat_session(test.s())->'competition'->'top')::text = current_setting('test.top'), 'le classement est inchangé');

-- ===== « Suivante » après retour : on rouvre la question jamais posée =====
select public.ouvrir_question(test.s());
select test.verifier(public.etat_session(test.s())->>'etat' = 'question' and test.ordre_courant(test.s()) = 5, 'Suivante après un retour d''une question ouverte : Q5 est reposée');
select test.verifier((select ouverte_le is not null from public.questions_session where id = current_setting('test.q5')::uuid), 'Q5 rouverte normalement');
call test.devenir(:'uA'); select public.atelier_aller_a(current_setting('test.q5')::uuid, 2);   -- l'atelier refonctionne
call test.devenir(:'uF');

-- ===== Reculer jusqu'au début, puis tout ré-avancer =====
select public.revenir_question_precedente(test.s());                                      -- Q5 ouverte -> résultats Q4
select test.verifier(test.ordre_courant(test.s()) = 4 and public.etat_session(test.s())->>'etat' = 'resultats', 'retour : résultats Q4');
select public.afficher_classement(test.s(), true);
select test.verifier(public.revenir_question_precedente(test.s())->'competition'->>'affichage' = 'resultats', 'retour depuis les résultats : affichage remis à resultats');
select test.verifier(test.ordre_courant(test.s()) = 3, 'retour depuis les résultats : Q3');
select public.revenir_question_precedente(test.s());
select public.revenir_question_precedente(test.s());
select test.verifier(test.ordre_courant(test.s()) = 1 and (public.etat_session(test.s())->>'a_question_precedente')::boolean = false, 'retour jusqu''à Q1 : plus de précédente');
select test.doit_echouer(format('select public.revenir_question_precedente(%L)', test.s()), 'Il n''y a pas de question précédente.');
select test.verifier((select count(*) from public.reponses where session_id = test.s()) = current_setting('test.nb_reponses')::int, 'revenir depuis les résultats n''efface rien');
select test.verifier((select count(*) filter (where fermee_le is not null) = 4 from public.questions_session where session_id = test.s()), 'les 4 questions fermées restent fermées');
select public.ouvrir_question(test.s()); select test.verifier(test.ordre_courant(test.s()) = 2 and public.etat_session(test.s())->>'etat' = 'resultats', 'Suivante : résultats de Q2 (pas de réouverture)');
select public.ouvrir_question(test.s()); select test.verifier(test.ordre_courant(test.s()) = 3 and public.etat_session(test.s())->>'etat' = 'resultats', 'Suivante : résultats de Q3');
select public.ouvrir_question(test.s()); select test.verifier(test.ordre_courant(test.s()) = 4 and public.etat_session(test.s())->>'etat' = 'resultats', 'Suivante : résultats de Q4');
select public.ouvrir_question(test.s()); select test.verifier(test.ordre_courant(test.s()) = 5 and public.etat_session(test.s())->>'etat' = 'question', 'Suivante : Q5 (jamais posée) s''ouvre');
select public.fermer_question(test.s());

-- ===== Q6 : retour depuis une question ouverte avec réponses =====
select public.ouvrir_question(test.s());
call test.devenir(:'uA'); select public.repondre(test.qid(test.s(), 6), '0');
call test.devenir(:'uC'); select public.repondre(test.qid(test.s(), 6), '1');
call test.devenir(:'uF');
select public.basculer_coup_de_coeur((select id from public.reponses where question_id = test.qid(test.s(), 6) and participant_id = current_setting('test.pa')::uuid));
select test.verifier((select count(*) from public.mentions where session_id = test.s() and type = 'coup_de_coeur') = 1, 'un coup de cœur sur une réponse de Q6');
select test.verifier((public.etat_session(test.s())->'question'->>'nb_reponses')::int = 2, 'Q6 : 2 personnes ont répondu');
select test.verifier(public.revenir_question_precedente(test.s())->>'etat' = 'resultats', 'revenir depuis Q6 ouverte');
select test.verifier(test.ordre_courant(test.s()) = 5, 'revenir depuis Q6 ouverte : résultats Q5');
select test.verifier((select count(*) from public.reponses where question_id = test.qid(test.s(), 6)) = 0, 'les réponses de Q6 sont supprimées');
select test.verifier((select count(*) from public.mentions where session_id = test.s() and type = 'coup_de_coeur') = 0, 'le coup de cœur de Q6 disparaît avec sa réponse');
select test.verifier((select ouverte_le is null and fermee_le is null from public.questions_session where id = test.qid(test.s(), 6)), 'Q6 : ouverte_le et fermee_le à null');
call test.devenir(:'uA');
select test.verifier((public.etat_session(test.s())->'mon_classement'->>'score')::int >= 2180, 'le score d''Alice ne compte plus Q6');
call test.devenir(:'uF');
select public.ouvrir_question(test.s());
select test.verifier(test.ordre_courant(test.s()) = 6 and public.etat_session(test.s())->>'etat' = 'question', 'Q6 reposée');
call test.devenir(:'uA'); select public.repondre(test.qid(test.s(), 6), '0');           -- peut répondre à nouveau
call test.devenir(:'uC'); select public.repondre(test.qid(test.s(), 6), '0');
call test.devenir(:'uF');
select public.fermer_question(test.s());
-- Personne ne peut répondre à une question fermée
call test.devenir(:'uB');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 6), '0'), 'Le temps est écoulé');
call test.devenir(:'uF');

-- ===== Exclusion + bilan =====
select public.exclure_participant(current_setting('test.pp1')::uuid);
select test.verifier((public.etat_session(test.s())->'competition'->>'nb_classes')::int = 8
                     and (public.etat_session(test.s())->'competition'->'top')::text not like '%P1%', 'participant exclu : non classé');
select public.afficher_classement(test.s(), true);
select test.verifier(public.passer_au_bilan(test.s())->>'etat' = 'bilan', 'passage au bilan');
select test.verifier(public.etat_session(test.s())->'competition'->>'affichage' = 'resultats', 'passer_au_bilan remet affichage = resultats');
select test.verifier(jsonb_array_length(public.etat_session(test.s())->'bilan'->'podium') = 3, 'bilan.podium : 3 places sous dix participants');
select test.verifier(public.etat_session(test.s())->'bilan'->'podium'->0->>'pseudo' = 'Alice'
                     and (public.etat_session(test.s())->'bilan'->'podium'->0->>'score')::int >= 3180
                     and (public.etat_session(test.s())->'bilan'->'podium'->0->>'rang')::int = 1, 'bilan.podium : Alice 1re avec son score total');
select test.verifier((select count(*) from jsonb_array_elements(public.etat_session(test.s())->'bilan'->'podium') x
                      where (select array_agg(k order by k) from jsonb_object_keys(x) k) = array['pseudo','rang','score']) = 3, 'podium : rang, pseudo, score uniquement');
select test.verifier(public.etat_session(test.s())->'bilan'->'jauge' is not null and public.etat_session(test.s())->'bilan'->'mentions' is not null, 'la jauge et les mentions du bilan sont toujours là');
select test.doit_echouer(format('select public.revenir_question_precedente(%L)', test.s()), 'Impossible de revenir en arrière maintenant.');
select test.doit_echouer(format('select public.afficher_classement(%L, true)', test.s()), 'avec les résultats');
call test.devenir(:'uA');
select test.verifier((public.etat_session(test.s())->'mon_classement'->>'rang')::int = 1
                     and (public.etat_session(test.s())->'mon_classement'->>'score')::int >= 3180
                     and public.etat_session(test.s())->'mon_score' is not null
                     and public.etat_session(test.s())->'rapport' is not null, 'bilan participant : mon_classement, mon_score et rapport');
call test.devenir(:'uF');

-- Export CSV : colonne points
select test.verifier((select sum(points) from public.export_session(test.s()) where pseudo = 'Alice') >= 3180, 'export : colonne points');
select test.verifier((select count(*) from public.export_session(test.s()) where points is null) = 0, 'export : points jamais nul');

-- Terminée : plus de retour possible
select public.terminer_session(test.s());
select test.doit_echouer(format('select public.revenir_question_precedente(%L)', test.s()), 'Impossible de revenir en arrière maintenant.');

-- ===== Mode coopératif : aucun point, aucun bloc compétition =====
insert into public.quiz (id, formateur_id, titre) values ('80000000-0000-0000-0000-000000000002', auth.uid(), 'Quiz coopératif');
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse) values
  ('80000000-0000-0000-0000-000000000002', 1, 'qcm', 'C1', '{A,B}', 0),
  ('80000000-0000-0000-0000-000000000002', 2, 'nuage', 'C2', null, null);
select set_config('test.s', public.lancer_session('80000000-0000-0000-0000-000000000002')->>'session_id', false);
select test.verifier((select not mode_competition from public.sessions where id = test.s()), 'session coopérative');
select set_config('test.code', (select code from public.quiz where id = '80000000-0000-0000-0000-000000000002'), false);
call test.devenir(:'uA'); select public.rejoindre_session(current_setting('test.code'), 'Alice');
call test.devenir(:'uF');
select test.doit_echouer(format('select public.revenir_question_precedente(%L)', test.s()), 'Impossible de revenir en arrière maintenant.');
select test.doit_echouer(format('select public.afficher_classement(%L, true)', test.s()), 'pas activé');
select public.ouvrir_question(test.s());
call test.devenir(:'uA'); select public.repondre(test.qid(test.s(), 1), '0');
select test.verifier(not (public.etat_session(test.s()) ? 'competition') and not (public.etat_session(test.s()) ? 'mon_classement'), 'coopératif : ni competition ni mon_classement (participant)');
call test.devenir(:'uF');
select public.fermer_question(test.s());
select test.verifier(not (public.etat_session(test.s()) ? 'competition'), 'coopératif : pas de bloc competition (formateur)');
select test.doit_echouer(format('select public.afficher_classement(%L, true)', test.s()), 'pas activé');
reset role;
select test.verifier((select points = 0 from public.reponses where session_id = test.s()), 'coopératif : 0 point');
call test.devenir(:'uF');
select public.ouvrir_question(test.s());                                                   -- Q2 (nuage), personne n'a répondu
select test.verifier(public.revenir_question_precedente(test.s())->>'etat' = 'resultats', 'coopératif : revenir fonctionne aussi');
select test.verifier(test.ordre_courant(test.s()) = 1 and (select count(*) from public.reponses where session_id = test.s()) = 1, 'coopératif : résultats Q1, réponse conservée');
select public.passer_au_bilan(test.s());
select test.verifier(not (public.etat_session(test.s())->'bilan' ? 'podium'), 'coopératif : pas de podium dans le bilan');
reset role;

-- ===== Clôture directe (terminer_session sur une question ouverte) : les points sont calculés =====
call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre, mode_competition) values ('80000000-0000-0000-0000-000000000003', auth.uid(), 'Compétition courte', true);
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse) values ('80000000-0000-0000-0000-000000000003', 1, 'qcm', 'K1', '{A,B}', 0);
select set_config('test.s', public.lancer_session('80000000-0000-0000-0000-000000000003')->>'session_id', false);
select set_config('test.code', (select code from public.quiz where id = '80000000-0000-0000-0000-000000000003'), false);
call test.devenir(:'uA'); select public.rejoindre_session(current_setting('test.code'), 'Alice');
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA'); select public.repondre(test.qid(test.s(), 1), '0');
reset role;
select test.verifier((select points = 0 from public.reponses where session_id = test.s()), 'question ouverte : points à 0');
call test.devenir(:'uF'); select public.terminer_session(test.s());
reset role;
select test.verifier((select points >= 990 from public.reponses where session_id = test.s()), 'terminer_session ferme la question et calcule les points');

-- ===== Petit groupe : trois places sous dix participants, cinq à partir de dix, jamais un score de 0 =====
insert into auth.users (id) select ('88880000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid from generate_series(1, 9) i;
insert into public.participants (session_id, utilisateur_id, pseudo)
  select test.s(), ('88880000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'G' || i from generate_series(1, 8) i;
insert into public.reponses (session_id, question_id, participant_id, valeur, est_correcte, temps_ms, points)
  select test.s(), test.qid(test.s(), 1), p.id, '0', true, 1000, 100 * right(p.pseudo, 1)::int
  from public.participants p where p.session_id = test.s() and p.pseudo in ('G1', 'G2', 'G3', 'G4', 'G5');
select test.verifier((select count(*) from public.participants where session_id = test.s()) = 9 and jsonb_array_length(public.classement_premiers(test.s())) = 3, 'neuf participants : trois places');
insert into public.participants (session_id, utilisateur_id, pseudo) values (test.s(), '88880000-0000-0000-0000-000000000009', 'G9');
select test.verifier(jsonb_array_length(public.classement_premiers(test.s())) = 5, 'dix participants : cinq places');
select test.verifier(not has_function_privilege('authenticated', 'public.classement_premiers(uuid)', 'execute'), 'classement_premiers : jamais appelable directement');
