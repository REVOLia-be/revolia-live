-- Lien d'inscription et « Mes formations » (étape 2) : surtout ce qui doit être REFUSÉ. Noms fictifs. Après 99j.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

-- Parcours de deux jours et une séance seule chez l'organisme Un, une séance chez l'organisme Deux.
select test.li_importer(
  test.li_cmd('lk-s1', 'Jour 1', 10, 'li-o1', 'li-c1', 'li-f1', 'li-q2'), test.li_cmd('lk-s2', 'Jour 2', 17, 'li-o1', 'li-c1', 'li-f2', 'li-q2'),
  test.li_cmd('lk-s3', 'Seule', 20, 'li-o1', 'li-c1', 'li-f1'), test.li_cmd('lk-s4', 'Ailleurs', 21, 'li-o2', 'li-c2', 'li-f2'),
  test.li_cmd('lk-s5', 'Pas confirmée', 22, 'li-o1', 'li-c1', 'li-f1', null, 'Pre-booking'));
insert into public.suivi_sequences (notion_id, titre) values ('li-q2', 'Parcours Lien') on conflict (notion_id) do nothing;
update public.suivi_seances set sequence_id = (select id from public.suivi_sequences where notion_id = 'li-q2') where notion_id in ('lk-s1', 'lk-s2');
update public.suivi_organismes set inscriptions = true where notion_id in ('li-o1', 'li-o2');

create function test.lk(p_seance text) returns text language sql stable as $$ select test.li_c(p_seance)->'lien'->>'jeton' $$;
-- Demande + email « reçu » : renvoie le jeton de confirmation (null si limite atteinte).
create function test.lk_dem(p_lien text, p_prenom text, p_nom text, p_email text) returns text language sql security definer as $$
  select public.suivi_demander_inscription(p_lien, p_prenom, p_nom, p_email)->>'jeton' $$;
create function test.lk_conf(p_lien text, p_prenom text, p_nom text, p_email text) returns text language sql as $$
  select public.suivi_inscription_confirmer(test.lk_dem(p_lien, p_prenom, p_nom, p_email))->>'connexion' $$;
create function test.lk_connecter(p_email text) returns jsonb language sql security definer as $$ select public.suivi_ouvrir_acces(public.suivi_demander_lien(p_email)->>'jeton') $$;
create function test.lk_titres(p_cnx text) returns text language sql as $$
  select coalesce(string_agg(x->>'titre', ',' order by x->>'titre'), '') from jsonb_array_elements(public.suivi_mes_formations(p_cnx)->'seances') x $$;
create function test.lk_vider() returns void language sql security definer as $$ delete from public.suivi_demandes_inscription where true; delete from public.suivi_demandes_lien where true $$;
grant execute on all functions in schema test to anon, authenticated;

-- ===== 1. Droits : rien d'interne n'est appelable, aucune table n'est lisible =====
set role anon;
select test.doit_echouer('select * from public.suivi_liens_inscription', 'permission');
select test.doit_echouer('select * from public.suivi_demandes_inscription', 'permission');
select test.doit_echouer('select * from public.suivi_connexions_participant', 'permission');
select test.doit_echouer('select public.suivi_demander_inscription(''x'', ''A'', ''B'', ''a@exemple.be'')', 'permission');
select test.doit_echouer('select public.suivi_seances_du_participant(''a@exemple.be'')', 'permission');
select test.doit_echouer('select public.suivi_lien_agir(gen_random_uuid(), array[gen_random_uuid()], ''admin'', '''', ''lien_creer'')', 'permission');
select test.doit_echouer('select public.suivi_lien_du_jeton(''x'')', 'permission');
select test.doit_echouer('select public.suivi_demande_du_jeton(''x'')', 'permission');
select test.doit_echouer('select public.suivi_inscription_lire(''inconnu'')', 'plus actif');
select test.doit_echouer('select public.suivi_inscription_lire(null)', 'plus actif');
select test.doit_echouer('select public.suivi_inscription_confirmer(null)', 'plus valable');
select test.doit_echouer('select public.suivi_mes_formations(null)', 'expiré');
select test.doit_echouer('select public.suivi_mes_formations(''li-rita'')', 'expiré');

-- ===== 2. Créer le lien : responsable, formateur, administration ; personne d'autre =====
select test.verifier(test.lk('lk-s1') is null and (test.li_c('lk-s1')->>'lien_possible')::boolean, 'pas de lien au départ');
select test.doit_echouer('select test.li_c(''lk-s1'', ''lien_creer'', ''{}'', ''omar'')', 'accessible');
select test.doit_echouer('select test.li_c(''lk-s1'', ''lien_pirate'')', 'inconnue');
select test.li_c('lk-s1', 'lien_creer');
select test.verifier(test.lk('lk-s1') ~ '^[0-9a-f]{32}$' and test.lk('lk-s1') = test.lk('lk-s2'), 'un lien commun aux deux jours');
select set_config('test.lk1', test.lk('lk-s1'), false);
select test.li_c('lk-s2', 'lien_creer');
select test.verifier(test.lk('lk-s1') = current_setting('test.lk1'), 'créer deux fois : même lien');
reset role;
select test.pf_qui('c2');
set role authenticated;
select test.verifier(test.li_e('lk-s2', false)->'lien'->>'jeton' = current_setting('test.lk1'), 'le formateur du jour 2 voit le lien');
select test.doit_echouer('select test.li_e(''lk-s1'', false, ''lien_arreter'')', 'accessible');
select test.pf_qui('0f');
select test.doit_echouer('select test.li_e(''lk-s5'', true, ''lien_creer'')', 'confirmée');
reset role;
select test.pf_qui('');

-- ===== 3. Page du lien commun : titre, dates, organisme, rien d'autre =====
select test.li_c('lk-s1', 'ajouter', test.li_p('Secrete', 'Personne', 'secrete@exemple.be'));
set role anon;
select test.verifier((select array_agg(k order by k) from jsonb_object_keys(public.suivi_inscription_lire(current_setting('test.lk1'))) k) = array['etat', 'jours', 'organisme', 'titre'], 'quatre informations');
select test.verifier((select array_agg(distinct k order by k) from jsonb_array_elements(public.suivi_inscription_lire(current_setting('test.lk1'))->'jours') j, jsonb_object_keys(j) k) = array['debut', 'fin', 'horaire_a_confirmer', 'titre'], 'un jour : dates et titre');
select test.verifier(public.suivi_inscription_lire(current_setting('test.lk1'))::text !~* 'secrete|rita|fo un|rue du test|lk-s', 'ni nom, ni responsable, ni formateur, ni lieu');
select test.verifier(public.suivi_inscription_lire(current_setting('test.lk1'))->>'titre' = 'Parcours Lien' and public.suivi_inscription_lire(current_setting('test.lk1'))->>'etat' = 'ouvert', 'titre du parcours');

-- ===== 4. Rien n'existe avant la confirmation ; même réponse pour une adresse connue ou non =====
select set_config('test.lkd', test.lk_dem(current_setting('test.lk1'), 'Zoé', 'Test-Demo', ' ZOE@exemple.be '), false);
select test.verifier(test.li_noms(test.li_c('lk-s1')) = 'Secrete:2' and (test.li_c('lk-s1')->'lien'->>'en_attente') = '1', 'demande : pas dans la liste, comptée sans nom');
select test.doit_echouer('select test.lk_connecter(''zoe@exemple.be'')', 'plus valable');
reset role;
select test.verifier((select array_agg(k order by k) from jsonb_object_keys(public.suivi_demander_inscription(current_setting('test.lk1'), 'Secrete', 'Personne', 'secrete@exemple.be')) k)
  = (select array_agg(k order by k) from jsonb_object_keys(public.suivi_demander_inscription(current_setting('test.lk1'), 'Inconnue', 'Personne', 'inconnue@exemple.be')) k), 'connue ou inconnue : même traitement');
select test.verifier(not exists (select 1 from public.suivi_demandes_inscription where jeton_hash = current_setting('test.lkd')), 'jeton jamais gardé en clair');
set role anon;
select test.verifier(public.suivi_inscription_relire(current_setting('test.lkd'))->>'prenom' = 'Zoé', 'relecture avant de confirmer');
select set_config('test.zoe', public.suivi_inscription_confirmer(current_setting('test.lkd'))->>'connexion', false);
select test.verifier(test.li_noms(test.li_c('lk-s1')) = 'Secrete:2,Zoé:2', 'confirmée : dans la liste, pour tout le parcours');
select test.verifier((select x->>'ajoute_par' from jsonb_array_elements(test.li_c('lk-s1')->'inscrits') x where x->>'prenom' = 'Zoé') = 'le lien d''inscription', 'origine visible');
select test.doit_echouer('select public.suivi_inscription_confirmer(current_setting(''test.lkd''))', 'plus valable');
select test.doit_echouer('select public.suivi_inscription_relire(current_setting(''test.lkd''))', 'plus valable');

-- ===== 5. « Mes formations » : ses séances, rien sur les autres =====
select test.verifier(test.lk_titres(current_setting('test.zoe')) = 'Jour 1,Jour 2', 'ses deux jours');
select test.verifier(public.suivi_mes_formations(current_setting('test.zoe'))::text !~* 'secrete|rita|fo un|places|prevus|_po', 'rien sur les autres');
select test.verifier((select array_agg(distinct k order by k) from jsonb_array_elements(public.suivi_mes_formations(current_setting('test.zoe'))->'seances') j, jsonb_object_keys(j) k)
  = array['debut', 'en_ligne', 'fin', 'horaire_a_confirmer', 'id', 'lien', 'lieu', 'organisme', 'sequence', 'statut', 'titre'], 'champs prévus seulement');
-- La connexion d'un participant n'ouvre ni la page de l'organisme ni la liste, et inversement.
select test.doit_echouer('select public.suivi_mon_suivi(current_setting(''test.zoe''))', 'expiré');
select test.doit_echouer('select public.suivi_participants_client(current_setting(''test.zoe''), test.li_s(''lk-s1''))', 'expiré');
-- Retirée d'un jour, puis séance annulée, puis réglage éteint.
select test.li_c('lk-s1', 'retirer', jsonb_build_object('id', test.li_id(test.li_c('lk-s1'), 'Zoé'), 'seance', test.li_s('lk-s2')));
select test.verifier(test.lk_titres(current_setting('test.zoe')) = 'Jour 1', 'retirée d''un jour');
select test.li_c('lk-s1', 'remettre', jsonb_build_object('id', test.li_id(test.li_c('lk-s1'), 'Zoé'), 'seance', test.li_s('lk-s2')));
reset role;
update public.suivi_seances set lieu = 'https://exemple.zoom.us/j/1' where notion_id = 'lk-s1';
select test.verifier(public.suivi_mes_formations(current_setting('test.zoe'))::text !~ 'zoom', 'lien écrit dans « Lieu » : pas envoyé');
update public.suivi_organismes set inscriptions = false where notion_id = 'li-o1';
select test.verifier(test.lk_titres(current_setting('test.zoe')) = '', 'réglage éteint : masqué');
select test.doit_echouer('select test.lk_connecter(''zoe@exemple.be'')', 'plus valable');
select test.verifier(public.suivi_inscription_lire(current_setting('test.lk1')) = '{"etat":"ferme"}', 'réglage éteint : lien fermé, sans détail');
select test.doit_echouer('select test.lk_dem(current_setting(''test.lk1''), ''Tard'', ''Test'', ''tard@exemple.be'')', 'closes');
update public.suivi_organismes set inscriptions = true where notion_id = 'li-o1';
select test.lk_vider();

-- ===== 6. S'inscrire avec l'adresse d'un autre : aucun accès, rien de modifié =====
select set_config('test.avant', (select md5(string_agg(i::text, '|' order by i.id)) from public.suivi_inscrits i), false);
select set_config('test.faux', test.lk_dem(current_setting('test.lk1'), 'Pirate', 'Test', 'zoe@exemple.be'), false);
select test.verifier((select md5(string_agg(i::text, '|' order by i.id)) from public.suivi_inscrits i) = current_setting('test.avant'), 'aucune donnée modifiée');
select test.verifier(test.lk_titres(current_setting('test.zoe')) = 'Jour 1,Jour 2', 'la vraie personne garde son accès');
-- Même boîte, autre personne : elle entre dans la liste, sans compte.
set role anon;
select test.verifier(public.suivi_inscription_confirmer(current_setting('test.faux'))->>'connexion' is null, 'boîte partagée : pas de connexion');
select test.verifier((select string_agg(x->>'prenom', ',') from jsonb_array_elements(test.li_c('lk-s1')->'inscrits') x where (x->>'partage')::boolean) = 'Pirate', 'signalé dans la liste');
select test.li_c('lk-s1', 'retirer', jsonb_build_object('id', test.li_id(test.li_c('lk-s1'), 'Pirate')));
-- Même personne écrite autrement : pas de doublon.
select test.verifier(test.lk_conf(current_setting('test.lk1'), 'TEST DEMO', 'Zoe', 'zoe@exemple.be') is not null and test.li_noms(test.li_c('lk-s1')) = 'Secrete:2,Zoé:2', 'accents, ordre et tirets : même personne');
-- Notée sans adresse par l'organisme : son adresse est complétée.
select test.li_c('lk-s1', 'ajouter', test.li_p('Max', 'Sansmail'));
select test.verifier(test.lk_conf(current_setting('test.lk1'), 'Max', 'Sansmail', 'max@exemple.be') is not null and test.li_noms(test.li_c('lk-s1')) = 'Max:2,Secrete:2,Zoé:2', 'adresse complétée, pas de doublon');
-- Déjà une autre adresse : jamais remplacée, une nouvelle ligne se voit dans la liste.
select test.verifier(test.lk_titres(test.lk_conf(current_setting('test.lk1'), 'Secrete', 'Personne', 'imposteur@exemple.be')) = 'Jour 1,Jour 2', 'autre adresse : autre inscription');
select test.verifier((select count(*) from jsonb_array_elements(test.li_c('lk-s1')->'inscrits') x where x->>'email' = 'secrete@exemple.be') = 1, 'l''adresse d''origine ne change pas');

-- ===== 7. Deux organismes : chacun ne voit que les siens, la personne voit les deux =====
select test.li_c('lk-s4', 'ajouter', test.li_p('Zoé', 'Test-Demo', 'zoe@exemple.be'), 'omar');
select test.verifier(test.lk_titres(current_setting('test.zoe')) = 'Ailleurs,Jour 1,Jour 2', 'la personne voit ses deux organismes');
select test.verifier(test.li_c('lk-s4', 'lire', '{}', 'omar')::text !~ 'Jour 1' and test.li_c('lk-s1')::text !~ 'Ailleurs', 'aucun organisme ne voit l''autre');
-- Corriger une adresse ne transmet jamais le reste.
select test.li_c('lk-s4', 'corriger', jsonb_build_object('id', test.li_id(test.li_c('lk-s4', 'lire', '{}', 'omar'), 'Zoé'), 'prenom', 'Zoé', 'nom', 'Test-Demo', 'email', 'autre@exemple.be'), 'omar');
select test.verifier(test.lk_titres(test.lk_connecter('autre@exemple.be')->>'participant') = 'Ailleurs', 'nouvelle adresse : cette formation seulement');
select test.verifier(test.lk_titres(current_setting('test.zoe')) = 'Jour 1,Jour 2', 'ancienne adresse : cette formation disparaît');

-- ===== 8. Connexion par email =====
reset role;
select test.lk_vider();
select test.verifier(public.suivi_demander_lien('jamais.vue@exemple.be') is null, 'inconnue : pas de lien');
select set_config('test.lkl', public.suivi_demander_lien('ZOE@exemple.be ')->>'jeton', false);
set role anon;
select test.doit_echouer('select public.suivi_ouvrir_lien(current_setting(''test.lkl''))', 'plus valable');
select set_config('test.lka', public.suivi_ouvrir_acces(current_setting('test.lkl'))::text, false);
select test.verifier(current_setting('test.lka')::jsonb->>'participant' is not null and current_setting('test.lka')::jsonb->>'responsable' is null, 'participant : pas d''espace organisme');
select test.doit_echouer('select public.suivi_ouvrir_acces(current_setting(''test.lkl''))', 'plus valable');
reset role;
select set_config('test.lkl', public.suivi_demander_lien('zoe@exemple.be')->>'jeton', false);
update public.suivi_demandes_lien set expire_le = now() - interval '1 second' where jeton_hash = public.suivi_empreinte(current_setting('test.lkl'));
select test.doit_echouer('select public.suivi_ouvrir_acces(current_setting(''test.lkl''))', 'plus valable');
-- Responsable et participante à la fois : les deux espaces.
select test.li_c('lk-s3', 'ajouter', test.li_p('Rita', 'Responsable', 'rita@exemple.be'));
select set_config('test.lka', test.lk_connecter('rita@exemple.be')::text, false);
select test.verifier(test.lk_titres(current_setting('test.lka')::jsonb->>'participant') = 'Seule' and public.suivi_mon_suivi(current_setting('test.lka')::jsonb->>'responsable') is not null, 'deux espaces, une seule adresse');
-- Se déconnecter, connexion expirée.
select public.suivi_participant_se_deconnecter(current_setting('test.lka')::jsonb->>'participant');
select test.doit_echouer('select public.suivi_mes_formations(current_setting(''test.lka'')::jsonb->>''participant'')', 'expiré');
-- Une rafale d'adresses inconnues ne bloque pas une vraie personne.
insert into public.suivi_demandes_lien (email) select 'rafale' || g || '@exemple.be' from generate_series(1, 200) g;
select test.verifier(public.suivi_demander_lien('rafale.encore@exemple.be') is null and not exists (select 1 from public.suivi_demandes_lien where email = 'rafale.encore@exemple.be'), 'rafale : plus rien d''enregistré');
select test.verifier(public.suivi_demander_lien('max@exemple.be') is not null, 'rafale : une vraie personne se connecte encore');

-- ===== 9. Limites et contenu du formulaire =====
select test.lk_vider();
select test.verifier(test.lk_dem(current_setting('test.lk1'), 'Lim', 'Ite', 'lim@exemple.be') is not null and test.lk_dem(current_setting('test.lk1'), 'Lim', 'Ite', 'lim@exemple.be') is not null
  and test.lk_dem(current_setting('test.lk1'), 'Lim', 'Ite', 'LIM@exemple.be') is not null, 'trois demandes par heure');
select test.verifier(test.lk_dem(current_setting('test.lk1'), 'Lim', 'Ite', 'lim@exemple.be') is null, 'quatrième : aucun email');
insert into public.suivi_demandes_inscription (lien_id, prenom, nom, email, jeton_hash)
select (select id from public.suivi_liens_inscription where jeton = current_setting('test.lk1')), 'A', 'B', 'flot' || g || '@exemple.be', 'flot' || g from generate_series(1, 57) g;
select test.verifier(test.lk_dem(current_setting('test.lk1'), 'Une', 'Autre', 'une.autre@exemple.be') is null, '60 par lien et par heure');
select test.lk_vider();
select test.doit_echouer('select test.lk_dem(current_setting(''test.lk1''), ''Gagnez www.exemple.be'', ''Test'', ''a@exemple.be'')', 'lettres');
select test.doit_echouer('select test.lk_dem(current_setting(''test.lk1''), ''http://x'', ''Test'', ''a@exemple.be'')', 'lettres');
select test.doit_echouer('select test.lk_dem(current_setting(''test.lk1''), ''A'', ''Test'', '''')', 'email');
select test.doit_echouer('select test.lk_dem(current_setting(''test.lk1''), ''A'', ''Test'', ''a@exemple'')', 'correcte');
select test.doit_echouer('select test.lk_dem(current_setting(''test.lk1''), '''', ''Test'', ''a@exemple.be'')', 'prénom');
select test.verifier(test.lk_dem(current_setting('test.lk1'), 'J. Éloïse', 'D’Exemple-Test', 'jeloise@exemple.be') is not null, 'nom avec accent, apostrophe et tiret');
-- 24 heures.
update public.suivi_demandes_inscription set expire_le = now() - interval '1 second' where email = 'jeloise@exemple.be';
select test.verifier(test.li_c('lk-s1')->'lien'->>'en_attente' = '0', 'expirée : plus en attente');

-- ===== 10. Places, liste complète, lien arrêté ou remplacé =====
select set_config('test.p1', test.lk_dem(current_setting('test.lk1'), 'Place', 'Un', 'place1@exemple.be'), false), set_config('test.p2', test.lk_dem(current_setting('test.lk1'), 'Place', 'Deux', 'place2@exemple.be'), false);
update public.suivi_seances set participants_prevus = (select count(distinct inscrit_id) from public.suivi_inscriptions where seance_id = test.li_s('lk-s1')) + 1 where notion_id in ('lk-s1', 'lk-s2');
set role anon;
select test.verifier(public.suivi_inscription_confirmer(current_setting('test.p1'))->>'connexion' is not null, 'dernière place');
select test.doit_echouer('select public.suivi_inscription_confirmer(current_setting(''test.p2''))', 'complète');
select test.verifier(public.suivi_inscription_lire(current_setting('test.lk1'))->>'etat' = 'complet', 'page : complet');
select test.doit_echouer('select test.lk_dem(current_setting(''test.lk1''), ''Trop'', ''Tard'', ''trop@exemple.be'')', 'complète');
reset role;
update public.suivi_seances set participants_prevus = 30 where notion_id in ('lk-s1', 'lk-s2');
select test.li_c('lk-s1', 'complete', '{"valeur":true}');
select test.doit_echouer('select public.suivi_inscription_confirmer(current_setting(''test.p2''))', 'closes');
select test.li_c('lk-s1', 'complete', '{"valeur":false}');
select test.li_c('lk-s1', 'lien_remplacer');
select test.verifier(test.lk('lk-s1') <> current_setting('test.lk1'), 'nouveau lien');
select test.doit_echouer('select public.suivi_inscription_lire(current_setting(''test.lk1''))', 'plus actif');
select test.doit_echouer('select test.lk_dem(current_setting(''test.lk1''), ''A'', ''Test'', ''a@exemple.be'')', 'plus actif');
select test.doit_echouer('select public.suivi_inscription_confirmer(current_setting(''test.p2''))', 'closes');
select set_config('test.lk1', test.lk('lk-s1'), false);
select test.pf_qui('0f');
select test.li_e('lk-s1', true, 'lien_arreter');
select test.verifier((select count(*) from jsonb_array_elements(test.li_e('lk-s1', true)->'historique') h where h->>'quoi' like 'lien%') = 3, 'historique du lien');
select test.pf_qui('');
select test.verifier(test.lk('lk-s1') is null, 'arrêté');
select test.doit_echouer('select public.suivi_inscription_lire(current_setting(''test.lk1''))', 'plus actif');
-- Séance passée à un autre organisme : le lien se ferme.
select test.li_c('lk-s3', 'lien_creer');
select set_config('test.lk3', test.lk('lk-s3'), false);
update public.suivi_seances set organisme_id = (select id from public.suivi_organismes where notion_id = 'li-o2') where notion_id = 'lk-s3';
select test.verifier(public.suivi_inscription_lire(current_setting('test.lk3')) = '{"etat":"ferme"}', 'autre organisme : lien fermé');
select test.verifier(test.li_c('lk-s3', 'lire', '{}', 'omar')->>'lien' is null, 'le nouvel organisme ne reçoit pas le lien');

-- ===== 11. Effacement =====
insert into public.suivi_demandes_inscription (lien_id, prenom, nom, email, jeton_hash, cree_le) select id, 'Vieille', 'Demande', 'v@exemple.be', 'vieille', now() - interval '3 days' from public.suivi_liens_inscription limit 1;
update public.suivi_connexions_participant set expire_le = now() - interval '31 days' where email = 'max@exemple.be';
select public.suivi_purger_inscrits();
select test.verifier(not exists (select 1 from public.suivi_demandes_inscription where prenom = 'Vieille') and not exists (select 1 from public.suivi_connexions_participant where email = 'max@exemple.be')
  and exists (select 1 from public.suivi_connexions_participant where email = 'zoe@exemple.be'), 'demandes et connexions anciennes effacées');
