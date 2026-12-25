-- Connecteur d'administration, étape 2 : les demandes à confirmer. Noms fictifs. S'exécute après 99n_admin_ia.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

select test.pf_qui(''), test.ia_app('');
delete from public.suivi_inscrits; delete from public.admin_ia_demandes; delete from public.admin_ia_journal;
select test.li_importer(
  test.li_cmd('de-s1', 'De jour 1', 50, 'li-o1', 'li-c1', 'li-f1', 'de-q'), test.li_cmd('de-s2', 'De jour 2', 51, 'li-o1', 'li-c1', 'li-f1', 'de-q'),
  test.li_cmd('de-s3', 'De seule', 60, 'li-o1', 'li-c1', 'li-f1'), test.li_cmd('de-s4', 'De ailleurs', 60, 'li-o2', 'li-c2', 'li-f2'));
-- Rita est aussi le contact d'une séance de l'organisme Deux.
update public.suivi_seances set contact_ids = array[test.c('li-c1'), test.c('li-c2')] where notion_id = 'de-s4';
update public.suivi_seances set sequence_id = (select id from public.suivi_sequences where notion_id = 'li-q1') where notion_id in ('de-s1', 'de-s2');
update public.suivi_seances set sequence_id = null where notion_id in ('ia-s1', 'li-s1', 'li-s2');
create function test.de(p_action text, p jsonb) returns jsonb language sql as $$ select public.admin_ia_demander(p_action, p) $$;
create function test.de_f(p text) returns uuid language sql stable security definer as $$ select id from public.suivi_formateurs where notion_id = p $$;
create function test.de_nb() returns bigint language sql security definer as $$ select count(*) from public.admin_ia_demandes $$;
create function test.de_insc() returns text language sql security definer as $$ select coalesce(string_agg(x, ',' order by x), '') from (select i.prenom || ':' || count(*) x from public.suivi_inscrits i join public.suivi_inscriptions n on n.inscrit_id = i.id group by i.id, i.prenom) y $$;
create function test.de_coupe(p text) returns boolean language sql security definer as $$ select acces_coupe from public.suivi_contacts where notion_id = p $$;
-- Passer de l'écran à l'application connectée, et retour.
create function test.de_ecran() returns void language sql as $$ select test.pf_qui('0f'), test.ia_app('') $$;
create function test.de_appli() returns void language sql as $$ select test.pf_qui('0f'), test.ia_app('app-admin') $$;
create function test.de_oui(p jsonb) returns jsonb language plpgsql as $$ declare r jsonb; begin perform test.de_ecran(); r := public.admin_ia_confirmer_demande((p->>'demande_id')::uuid); perform test.de_appli(); return r; end $$;
grant execute on all functions in schema test to anon, authenticated;
select test.de_ecran(); set role authenticated;
select public.admin_ia_regler_application('app-admin', 'ChatGPT', true);
select public.suivi_admin_regler_inscriptions(test.ia_org('li-o1'), true); select public.suivi_admin_regler_participants_ia(test.ia_org('li-o1'), true);
select public.suivi_admin_regler_emails_participants(test.ia_org('li-o1'), 'jamais');

-- ===== 1. L'IA dépose, elle ne confirme jamais =====
select test.de_appli();
select test.ia_ok(test.ia_pre('ajouter', 'de-s1', test.ia_gens('Ana Un ana@exemple.be', 'Bob Deux'))) is not null as x \gset
select test.verifier(test.de_insc() = 'Ana:2,Bob:2', 'deux personnes, deux jours');
select x->>'participant_id' as ana from jsonb_array_elements(public.admin_ia_participants(test.li_s('de-s1'))->'participants') x where x->>'prenom' = 'Ana' \gset
select test.de('retirer', jsonb_build_object('seance_id', test.li_s('de-s1'), 'participant_id', :'ana')) as d1 \gset
select test.verifier(:'d1'::jsonb->>'resume' like 'Retirer Ana Un : « Parcours Test » (Organisme Un,%' and :'d1' like '%2 jours%' and :'d1' like '%vue=confirmer%', 'résumé et effets');
select test.verifier(test.de_insc() = 'Ana:2,Bob:2' and test.de_nb() = 1, 'rien n''a changé');
select test.doit_echouer(format('select public.admin_ia_confirmer_demande(%L)', :'d1'::jsonb->>'demande_id'), 'administration');
select test.doit_echouer(format('select public.admin_ia_clore_demande(%L, true)', :'d1'::jsonb->>'demande_id'), 'administration');
select test.doit_echouer('select * from public.admin_ia_demandes', 'permission');
select test.doit_echouer(format('select public.admin_ia_demande(%L)', :'d1'::jsonb->>'demande_id'), 'permission');
select test.doit_echouer('select public.admin_ia_enregistrer(''retirer'', null, null, null, null, null, null)', 'permission');
select test.doit_echouer('select public.admin_ia_personne(''{}'')', 'permission');
select test.verifier(jsonb_array_length(public.admin_ia_demandes()->'demandes') = 1, 'l''IA relit ses demandes');
-- Refaite : elle remplace la précédente.
select test.de('retirer', jsonb_build_object('seance_id', test.li_s('de-s1'), 'participant_id', :'ana')) as d1 \gset
select test.verifier(test.de_nb() = 1, 'pas de doublon');
-- Ni un formateur, ni une application sans droit, ni un visiteur.
select test.pf_qui('c1');
select test.doit_echouer('select test.de(''acces_couper'', ''{}'')', 'réservé');
select test.ia_app(''); select test.doit_echouer(format('select public.admin_ia_confirmer_demande(%L)', :'d1'::jsonb->>'demande_id'), 'administration');
select test.pf_qui('0f'); select test.ia_app('app-quiz');
select test.doit_echouer('select test.de(''acces_couper'', ''{}'')', 'pas autorisée');
select test.doit_echouer('select public.admin_ia_demandes()', 'pas autorisée');
reset role; set role anon;
select test.doit_echouer('select test.de(''acces_couper'', ''{}'')', 'permission');
select test.doit_echouer('select public.admin_ia_confirmer_demande(gen_random_uuid())', 'permission');
reset role; set role authenticated;

-- ===== 2. Retirer un participant =====
select test.de_oui(:'d1') as r \gset
select test.verifier(:'r'::jsonb = '{"fait":true}' and test.de_insc() = 'Bob:2' and test.de_nb() = 0, 'confirmé : retirée, demande effacée');
select test.doit_echouer(format('select test.de_oui(%L)', :'d1'), 'n''existe plus');
select test.de_appli();
select x->>'participant_id' as bob from jsonb_array_elements(public.admin_ia_participants(test.li_s('de-s1'))->'participants') x \gset
select test.de('retirer', jsonb_build_object('seance_id', test.li_s('de-s2'), 'participant_id', :'bob', 'ce_jour_seulement', true)) as d \gset
select test.verifier(:'d' like '%garde ses autres jours%', 'un seul jour');
select test.de_oui(:'d') as r \gset
select test.verifier(test.de_insc() = 'Bob:1', 'retiré d''un jour seulement');
select test.doit_echouer(format('select test.de(''retirer'', jsonb_build_object(''seance_id'', test.li_s(''de-s2''), ''participant_id'', %L, ''ce_jour_seulement'', true))', :'bob'), 'pas inscrite à ce jour');
select test.doit_echouer(format('select test.de(''retirer'', jsonb_build_object(''seance_id'', test.li_s(''de-s3''), ''participant_id'', %L))', :'bob'), 'pas sur la liste');
select test.doit_echouer('select test.de(''retirer'', ''{"seance_id":"n''''importe quoi"}'')', 'identifiant');
-- La fiche change entre la demande et le clic.
select test.de('retirer', jsonb_build_object('seance_id', test.li_s('de-s1'), 'participant_id', :'bob')) as d \gset
reset role; update public.suivi_inscrits set nom = 'Entretemps' where id = :'bob'; set role authenticated;
select test.doit_echouer(format('select test.de_oui(%L)', :'d'), 'changé depuis');
select test.verifier(test.de_insc() = 'Bob:1' and test.de_nb() = 1, 'rien, et la demande reste à refuser');
select test.de_ecran(); select public.admin_ia_clore_demande((:'d'::jsonb->>'demande_id')::uuid, false);
select test.verifier(test.de_nb() = 0 and public.admin_ia_historique()#>>'{0,details,confirmee}' = 'false', 'refusée : effacée, et notée');
-- L'organisme est refermé à l'IA entre-temps.
select test.de_appli();
select test.de('retirer', jsonb_build_object('seance_id', test.li_s('de-s1'), 'participant_id', :'bob')) as d \gset
select test.de_ecran(); select public.suivi_admin_regler_participants_ia(test.ia_org('li-o1'), false);
select test.doit_echouer(format('select test.de_oui(%L)', :'d'), 'accessibles');
select test.de_ecran(); select public.suivi_admin_regler_participants_ia(test.ia_org('li-o1'), true);
select public.admin_ia_clore_demande((:'d'::jsonb->>'demande_id')::uuid, false);

-- ===== 3. Emails automatiques : l'ajout attend le clic =====
select public.suivi_admin_regler_emails_participants(test.ia_org('li-o1'), 'automatique'); select test.de_appli();
select test.ia_pre('ajouter', 'de-s3', test.ia_gens('Cid Trois cid@exemple.be')) as d \gset
select test.verifier(:'d' like '%Cid Trois, cid@exemple.be : à ajouter%' and test.de_insc() = 'Bob:1', 'demande lisible, rien d''enregistré');
select test.doit_echouer(format('select public.admin_ia_appliquer(%L, %L)', :'d'::jsonb->>'demande_id', :'d'::jsonb->>'resume'), 'plus');
select test.de_oui(:'d') as r \gset
select test.verifier(test.de_insc() = 'Bob:1,Cid:1', 'confirmé : ajoutée');
select x->>'participant_id' as cid from jsonb_array_elements(public.admin_ia_participants(test.li_s('de-s3'))->'participants') x \gset
select test.ia_pre('corriger', 'de-s3', jsonb_build_object('participant_id', :'cid', 'prenom', 'Cyd')) as d \gset
select test.de_oui(:'d') as r \gset
select test.verifier(test.de_insc() = 'Bob:1,Cyd:1', 'correction confirmée');
select test.de_ecran(); select public.suivi_admin_regler_emails_participants(test.ia_org('li-o1'), 'jamais'); select test.de_appli();

-- ===== 4. Responsables =====
select test.verifier(public.admin_ia_organismes()::text like '%' || test.c('li-c1') || '%' and public.admin_ia_formateurs()::text like '%' || test.de_f('li-f1') || '%', 'identifiants donnés à l''IA');
select test.de('responsable_remplacer', jsonb_build_object('organisme_id', test.ia_org('li-o1'), 'responsable_id', test.c('li-c1'), 'personne', '{"prenom":"Sacha","nom":"Suite","email":"SUITE@exemple.be "}'::jsonb)) as d \gset
select test.verifier(:'d'::jsonb->>'resume' = 'Remplacer Rita Responsable par Sacha Suite : Organisme Un' and :'d' like '%Une fiche sera créée%' and :'d' like '%tous ses organismes : Organisme Deux, Organisme Un%' and :'d' like '%De seule%' and :'d' not like '%De ailleurs%', 'remplacer : séances de cet organisme, coupure partout');
select test.de_oui(:'d') as r \gset
select test.verifier(:'r'::jsonb->>'fait' = 'false' and :'r'::jsonb#>>'{ancien,a_couper}' = 'true' and :'r'::jsonb#>>'{personne,email}' = 'suite@exemple.be' and test.de_nb() = 1 and not test.de_coupe('li-c1'), 'Notion : l''écran s''en charge, la demande reste jusqu''à la fin');
select test.de_ecran();
select test.verifier(jsonb_array_length(public.suivi_admin_contact_cibles((:'r'::jsonb->>'organisme')::uuid, array(select x::uuid from jsonb_array_elements_text(:'r'::jsonb->'seances') x))->'seances') = jsonb_array_length(:'r'::jsonb->'seances'), 'séances acceptées par la fonction de l''écran');
select public.admin_ia_clore_demande((:'d'::jsonb->>'demande_id')::uuid, true); select test.verifier(test.de_nb() = 0, 'close');
select test.de_appli();
select test.doit_echouer('select test.de(''responsable_remplacer'', jsonb_build_object(''organisme_id'', test.ia_org(''li-o1''), ''responsable_id'', test.c(''li-c1''), ''personne'', ''{"prenom":"Rita","nom":"R","email":"rita@exemple.be"}''::jsonb))', 'à remplacer');
select test.doit_echouer('select test.de(''responsable_remplacer'', jsonb_build_object(''organisme_id'', test.ia_org(''li-o1''), ''responsable_id'', test.c(''li-c2''), ''personne'', ''{"prenom":"A","nom":"B","email":"ab@exemple.be"}''::jsonb))', 'aucune séance');
select test.doit_echouer('select test.de(''responsable_ajouter'', jsonb_build_object(''organisme_id'', test.ia_org(''li-o1''), ''seance_ids'', jsonb_build_array(test.li_s(''de-s4'')), ''personne'', ''{"prenom":"A","nom":"B","email":"ab@exemple.be"}''::jsonb))', 'autre organisme');
select test.doit_echouer('select test.de(''responsable_ajouter'', jsonb_build_object(''organisme_id'', test.ia_org(''li-o1''), ''seance_ids'', jsonb_build_array(test.li_s(''de-s3'')), ''personne'', ''{"prenom":"A","nom":"B"}''::jsonb))', 'adresse');
select test.de('responsable_ajouter', jsonb_build_object('organisme_id', test.ia_org('li-o1'), 'seance_ids', jsonb_build_array(test.li_s('de-s3')), 'personne', '{"prenom":"Pierre","nom":"Paul","email":"omar@exemple.be"}'::jsonb)) as d \gset
select test.verifier(:'d' like '%déjà celle de Omar Autre%' and :'d'::jsonb->>'resume' like 'Ajouter Omar Autre comme responsable%', 'adresse déjà connue : signalé');
-- La séance bouge avant le clic.
reset role; update public.suivi_seances set debut = debut + interval '1 day', fin = fin + interval '1 day' where notion_id = 'de-s3'; set role authenticated;
select test.doit_echouer(format('select test.de_oui(%L)', :'d'), 'changé depuis');

-- ===== 5. Accès =====
select test.de_appli();
select test.de('acces_couper', jsonb_build_object('responsable_id', test.c('li-c1'))) as d \gset
select test.verifier(:'d' like '%Organisme Deux, Organisme Un%' and :'d' like '%plus personne à prévenir%' and not test.de_coupe('li-c1'), 'effets annoncés, rien de coupé');
select test.de_oui(:'d') as r \gset
select test.verifier(test.de_coupe('li-c1'), 'accès coupé au clic');
select test.doit_echouer('select test.de(''acces_couper'', jsonb_build_object(''responsable_id'', test.c(''li-c1'')))', 'déjà coupé');
select test.doit_echouer('select test.de(''responsable_ajouter'', jsonb_build_object(''organisme_id'', test.ia_org(''li-o1''), ''personne'', jsonb_build_object(''responsable_id'', test.c(''li-c1''))))', 'est coupé');
select test.verifier(test.de('responsable_ajouter', jsonb_build_object('organisme_id', test.ia_org('li-o1'), 'personne', '{"prenom":"Lou","nom":"Neuf","email":"lou@exemple.be"}'::jsonb))::text like '%De jour 1%', 'par défaut : les séances sans responsable');
select test.de_oui(test.de('acces_rendre', jsonb_build_object('responsable_id', test.c('li-c1')))) as r \gset
select test.verifier(not test.de_coupe('li-c1'), 'accès rendu au clic');

-- ===== 6. Formateurs =====
select test.de('formateur_inviter', '{"nom":"Nina Neuve","email":"Nina@exemple.be"}') as d \gset
select test.de_oui(:'d') as r \gset
reset role; select test.verifier(:'r'::jsonb->>'invite' = 'nina@exemple.be' and exists (select 1 from public.formateurs_invitations where email = 'nina@exemple.be' and nom = 'Nina Neuve'), 'invitation prête'); set role authenticated;
select test.doit_echouer('select test.de(''formateur_inviter'', ''{"nom":"Nina","email":"nina@exemple.be"}'')', 'déjà invité');
select test.doit_echouer('select test.de(''formateur_inviter'', ''{"nom":"Nina"}'')', 'adresse');
select test.de('formateur_attribuer', jsonb_build_object('seance_id', test.li_s('de-s1'), 'formateur_id', test.de_f('li-f2'))) as d \gset
select test.verifier(:'d' like '%Fo Deux remplace Fo Un%' and :'d' like '%Fo Un n''est pas prévenu%', 'effets du changement de formateur');
select test.de_oui(:'d') as r \gset
select test.verifier(:'r'::jsonb = jsonb_build_object('fait', false, 'seance', test.li_s('de-s1'), 'formateur', test.de_f('li-f2')), 'écrit dans Notion par l''écran');
select test.doit_echouer('select test.de(''formateur_attribuer'', jsonb_build_object(''seance_id'', test.li_s(''de-s1''), ''formateur_id'', test.de_f(''li-f1'')))', 'Rien à changer');
select test.verifier(test.de('formateur_attribuer', jsonb_build_object('seance_id', test.li_s('de-s1')))->>'resume' like 'Retirer Fo Un :%', 'retirer le formateur');
select test.doit_echouer('select test.de(''supprimer_organisme'', ''{}'')', 'Action inconnue');

-- ===== 7. Traces, limites, coupure =====
reset role;
select test.verifier((select string_agg(details::text || action, '') from public.admin_ia_journal) !~ 'Ana|Cid|Rita|Nina|@', 'historique sans nom ni adresse');
delete from public.admin_ia_demandes;
insert into public.admin_ia_demandes (client_id, compte_id, action, donnees, resume, etat) select 'app-admin', '00000000-0000-0000-0000-00000000000f', 'acces_couper', jsonb_build_object('n', i), 'x', 'x' from generate_series(1, 20) i;
select test.de_appli(); set role authenticated;
select test.doit_echouer('select test.de(''acces_couper'', jsonb_build_object(''responsable_id'', test.c(''li-c1'')))', '20 demandes');
reset role; update public.admin_ia_demandes set expire_le = now() - interval '1 second'; set role authenticated;
select test.de('acces_couper', jsonb_build_object('responsable_id', test.c('li-c1'))) as d \gset
select test.verifier(test.de_nb() = 1, 'les demandes expirées s''effacent');
reset role; update public.admin_ia_demandes set expire_le = now() - interval '1 second'; set role authenticated;
select test.doit_echouer(format('select test.de_oui(%L)', :'d'), 'n''existe plus');
select test.de_ecran(); select test.verifier(jsonb_array_length(public.admin_ia_etat()->'demandes') = 0, 'expirée : invisible');
select test.de_appli(); select test.de('acces_couper', jsonb_build_object('responsable_id', test.c('li-c1'))) as d \gset
select test.de_ecran(); select test.verifier(public.admin_ia_etat()#>>'{demandes,0,application}' = 'ChatGPT', 'visible à l''écran');
select public.admin_ia_regler_application('app-admin', '', false);
select test.verifier(test.de_nb() = 0, 'application coupée : ses demandes sont effacées');
reset role; select test.pf_qui(''); select test.ia_app('');
select 'Demandes à confirmer : tests passés.';
