-- =============================================================================
-- Logo de l'organisateur (co-marquage REVOLia × Organisateur) — voir docs/SPEC-LOGO-ORGANISATEUR.md
--
--   * quiz.logo_organisateur / logo_organisateur_fonce / taille_logo_organisateur ;
--   * bucket de stockage PUBLIC « organisateurs » (svg, png ; 2 Mo) : dépôt par un formateur
--     actif dans son dossier <uid>/ (modèle « quiz-images »), aucune suppression par les clients ;
--   * sessions.organisateur : copie FIGÉE au lancement (adresses publiques complètes, via
--     url_publique_stockage) ; null si pas de logo OU si le quiz a une charte (le logo ne
--     s'affiche qu'avec la charte REVOLia) ;
--   * etat_session / infos_session / charte_par_code renvoient `organisateur`.
-- Les FICHIERS du bucket ne sont jamais supprimés par la base ni par le client : une session
-- déjà lancée y fait référence.
--
-- Fonctions reprises de 20261205000023 (dernières définitions : 23 ne sont pas redéfinies par 24)
-- en n'ajoutant que `organisateur`.
-- =============================================================================

-- Politique d'UPDATE du quiz (« formateur ou admin gère les quiz », 20261123000015) : table entière,
-- et droits de table complets pour `authenticated` (20261121000005) : le propriétaire écrit les
-- nouvelles colonnes sans rien changer.

alter table public.quiz
  add column logo_organisateur text
    constraint quiz_logo_organisateur_format
    check (logo_organisateur is null or logo_organisateur ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(svg|png)$'),
  add column logo_organisateur_fonce text
    constraint quiz_logo_organisateur_fonce_format
    check (logo_organisateur_fonce is null or logo_organisateur_fonce ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(svg|png)$'),
  add column taille_logo_organisateur smallint not null default 100
    constraint quiz_taille_logo_organisateur_bornes check (taille_logo_organisateur between 75 and 250),
  add constraint quiz_logo_organisateur_fonce_sans_clair
    check (logo_organisateur_fonce is null or logo_organisateur is not null);

alter table public.sessions add column organisateur jsonb;

-- -----------------------------------------------------------------------------
-- Formats JSON (internes)
-- -----------------------------------------------------------------------------
-- Copie « format session » (celle qui est figée dans sessions.organisateur) ; null sans logo clair
create or replace function public.organisateur_format_session(p_clair text, p_fonce text, p_taille int)
returns jsonb language sql immutable set search_path = '' as $$
  select case when p_clair is null then null
              else jsonb_build_object(
                'logo_clair', public.url_publique_stockage('organisateurs', p_clair),
                'logo_fonce', public.url_publique_stockage('organisateurs', p_fonce),
                'taille',     coalesce(p_taille, 100)) end;
$$;
revoke execute on function public.organisateur_format_session(text, text, int) from public, anon, authenticated;

-- charte_par_code renvoyait la charte ou null (REVOLia). Pour rester compatible : avec une charte, la même
-- charte plus la clé `organisateur` (null) ; sans charte mais avec logo : {"organisateur": {...}}, objet SANS
-- `nom` (le client le lit comme « charte REVOLia + organisateur ») ; ni l'un ni l'autre : null, comme avant.
create or replace function public.charte_ou_organisateur(p_charte jsonb, p_organisateur jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when p_charte is not null then p_charte || jsonb_build_object('organisateur', p_organisateur)
              when p_organisateur is not null then jsonb_build_object('organisateur', p_organisateur) end;
$$;
revoke execute on function public.charte_ou_organisateur(jsonb, jsonb) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Stockage : bucket public « organisateurs » (ignoré par la base de test locale).
-- Modèle « quiz-images » (20261123000016), sans modification ni suppression par les clients.
-- -----------------------------------------------------------------------------
do $do$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    raise notice 'Pas de schéma storage : partie stockage ignorée (base de test).';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('organisateurs', 'organisateurs', true, 2097152, array['image/svg+xml', 'image/png'])
  on conflict (id) do update set public = true, file_size_limit = 2097152,
    allowed_mime_types = array['image/svg+xml', 'image/png'];

  execute $p$create policy "formateur dépose le logo de son organisateur" on storage.objects
    for insert to authenticated
    with check (bucket_id = 'organisateurs' and public.est_formateur()
                and (storage.foldername(name))[1] = auth.uid()::text)$p$;
end
$do$;

-- -----------------------------------------------------------------------------
-- lancer_session : dernière définition 20261205000023 + copie figée de l'organisateur (null si charte)
-- -----------------------------------------------------------------------------
create or replace function public.lancer_session(
  p_quiz uuid, p_mode_tables boolean default false, p_noms_tables text[] default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  qz  public.quiz;
  s   public.sessions;
  vide text;
  ancienne uuid;
begin
  select * into qz from public.quiz where id = p_quiz and formateur_id = auth.uid() and public.est_formateur();
  if not found then
    raise exception 'Ce quiz est introuvable.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.questions where quiz_id = qz.id) then
    raise exception 'Ajoute au moins une question avant de lancer le quiz.' using errcode = '22023';
  end if;
  select q.enonce into vide from public.questions q
  where q.quiz_id = qz.id and q.type = 'atelier'
    and not exists (select 1 from public.etapes_atelier e where e.question_id = q.id)
  order by q.ordre limit 1;
  if found then
    raise exception 'L''atelier « % » n''a aucune étape. Ajoute-en au moins une avant de lancer le quiz.', vide
      using errcode = '22023';
  end if;
  if p_mode_tables and coalesce(array_length(p_noms_tables, 1), 0) < 2 then
    raise exception 'Le mode « par table » demande au moins deux tables.' using errcode = '22023';
  end if;

  -- Une seule session non terminée par code : on archive celles de ce quiz
  for ancienne in select id from public.sessions where quiz_id = qz.id and etat <> 'terminee' loop
    perform public.cloturer_session(ancienne);
  end loop;

  -- Une session en cours d'un AUTRE quiz (ancien code) occuperait encore ce code
  if exists (select 1 from public.sessions where code = qz.code and etat <> 'terminee') then
    raise exception 'Une session en cours utilise encore le code de ce quiz. Change le code du quiz, ou attends la fin de cette session.'
      using errcode = '23505';
  end if;

  insert into public.sessions (formateur_id, quiz_id, titre, code, mode_tables, celebrations, mode_competition, charte, organisateur)
  values (auth.uid(), qz.id, qz.titre, qz.code, p_mode_tables, qz.celebrations, qz.mode_competition,
          case when qz.charte_id is null then null else public.charte_format_session(qz.charte_id) end,
          case when qz.charte_id is null
               then public.organisateur_format_session(qz.logo_organisateur, qz.logo_organisateur_fonce, qz.taille_logo_organisateur) end)
  returning * into s;

  insert into public.questions_session
    (session_id, ordre, type, enonce, choix, bonne_reponse, bonnes_reponses, annoncer_nombre,
     libelle_min, libelle_max, duree_secondes, explication, image_question, images_choix, max_reponses)
  select s.id, row_number() over (order by ordre), type, enonce, choix, bonne_reponse, bonnes_reponses,
         annoncer_nombre, libelle_min, libelle_max, duree_secondes, explication, image_question, images_choix,
         max_reponses
  from public.questions where quiz_id = qz.id;

  -- Étapes des ateliers : on retrouve la question de session par sa position dans le déroulé
  insert into public.etapes_session
    (session_id, question_id, ordre, titre, consigne, fichiers, liens, prompts, rendu_attendu)
  select s.id, qs.id, e.ordre, e.titre, e.consigne, e.fichiers, e.liens, e.prompts, e.rendu_attendu
  from public.etapes_atelier e
  join (select id, row_number() over (order by ordre) rang
        from public.questions where quiz_id = qz.id) qq on qq.id = e.question_id
  join public.questions_session qs on qs.session_id = s.id and qs.ordre = qq.rang;

  if p_mode_tables then
    insert into public.tables_salle (session_id, nom, ordre)
    select s.id, trim(nom), ord from unnest(p_noms_tables) with ordinality as t(nom, ord);
  end if;

  return jsonb_build_object('session_id', s.id, 'code', s.code);
end $$;

-- -----------------------------------------------------------------------------
-- etat_session : dernière définition 20261205000023 + `organisateur`
-- -----------------------------------------------------------------------------
create or replace function public.etat_session(p_session uuid, p_vue text default 'auto')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s          public.sessions;
  q          public.questions_session;
  formateur  boolean;
  moi        public.participants;
  resultat   jsonb;
  ma_prog    public.progression_atelier;
begin
  select * into s from public.sessions where id = p_session;
  if not found then
    raise exception 'Ce quiz n''existe plus.' using errcode = 'P0002';
  end if;
  formateur := public.anime_session(s.id) and coalesce(p_vue, 'auto') <> 'participant';
  if not formateur then
    select * into moi from public.participants where session_id = s.id and utilisateur_id = auth.uid();
    if not found then
      raise exception 'Tu ne participes pas à ce quiz. Rejoins-le avec son code.' using errcode = '42501';
    end if;
  end if;

  resultat := jsonb_build_object(
    'maintenant',      now(),               -- pour caler l'horloge du téléphone
    'session_id',      s.id,
    'titre',           s.titre,
    'code',            s.code,
    'etat',            s.etat,
    'mode_tables',     s.mode_tables,
    'nb_questions',    (select count(*) from public.questions_session where session_id = s.id),
    'nb_participants', (select count(*) from public.participants where session_id = s.id),
    'jauge',           public.jauge_session(s.id),
    'charte',          s.charte,            -- copie figée au lancement ; null = REVOLia
    'organisateur',    s.organisateur       -- logo de l'organisateur figé au lancement ; null = aucun
  );

  if not formateur then
    resultat := resultat || jsonb_build_object(
      'moi', jsonb_build_object('participant_id', moi.id, 'pseudo', moi.pseudo, 'table_id', moi.table_id));
  end if;

  -- Formateur : y a-t-il une question précédente (déjà fermée) à revoir ?
  if formateur then
    resultat := resultat || jsonb_build_object('a_question_precedente',
      s.etat in ('question', 'resultats') and exists (
        select 1 from public.questions_session pq
        where pq.session_id = s.id and pq.fermee_le is not null
          and pq.ordre < (select c.ordre from public.questions_session c where c.id = s.question_courante_id)));
  end if;

  -- Mode compétition : top 5 visible par tous ; rang et score personnels pour le participant.
  -- Seules les questions fermées comptent (les points d'une question ouverte trahiraient la bonne réponse).
  if s.mode_competition then
    resultat := resultat || jsonb_build_object('competition', jsonb_build_object(
      'affichage',  s.affichage,
      'top',        coalesce((select jsonb_agg(jsonb_build_object('rang', c.rang, 'pseudo', c.pseudo, 'score', c.score)
                                               order by c.rang, lower(c.pseudo))
                              from (select * from public.classement_session(s.id)
                                    order by rang, lower(pseudo) limit 5) c), '[]'::jsonb),
      'nb_classes', (select count(*) from public.classement_session(s.id))));
    if not formateur then
      resultat := resultat || jsonb_build_object('mon_classement', (
        select jsonb_build_object(
          'score',      c.score,
          'rang',       c.rang,
          'nb_classes', (select count(*) from public.classement_session(s.id)),
          'points_derniere_question',
            case when exists (select 1 from public.questions_session lq
                              where lq.id = s.question_courante_id and lq.fermee_le is not null)
                 then (select coalesce(sum(r.points), 0)::int from public.reponses r
                       where r.question_id = s.question_courante_id and r.participant_id = moi.id) end)
        from public.classement_session(s.id) c where c.participant_id = moi.id));
    end if;
  end if;

  if s.question_courante_id is not null then
    select * into q from public.questions_session where id = s.question_courante_id;
    resultat := resultat || jsonb_build_object(
      'question', jsonb_build_object(
        'id',             q.id,
        'ordre',          q.ordre,
        'type',           q.type,
        'enonce',         q.enonce,
        'image',          q.image_question,      -- chemin dans le stockage « quiz-images »
        'images_choix',   to_jsonb(q.images_choix),
        'choix',          to_jsonb(q.choix),     -- jamais bonne_reponse ni bonnes_reponses ici
        -- Nombre de bonnes réponses, seulement si le formateur choisit de l'annoncer
        'nb_bonnes',      case when q.type = 'qcm_multiple' and q.annoncer_nombre
                               then cardinality(q.bonnes_reponses) end,
        'libelle_min',    q.libelle_min,
        'libelle_max',    q.libelle_max,
        'duree_secondes', q.duree_secondes,
        'ouverte_le',     q.ouverte_le,
        'fin_reponses_le', s.fin_reponses_le,
        'max_reponses',   q.max_reponses,
        -- Nombre de PERSONNES ayant répondu ; le total des réponses est à part
        'nb_reponses',    (select count(distinct participant_id) from public.reponses where question_id = q.id),
        'nb_reponses_total', (select count(*) from public.reponses where question_id = q.id)
      ));
    if not formateur then
      resultat := resultat || jsonb_build_object(
        'a_repondu', case when q.type = 'ouverte'
                          then (select count(*) from public.reponses
                                where question_id = q.id and participant_id = moi.id) >= q.max_reponses
                          else exists (select 1 from public.reponses
                                       where question_id = q.id and participant_id = moi.id) end);
      if q.type = 'ouverte' then
        resultat := resultat || jsonb_build_object(
          'mes_reponses', coalesce((select jsonb_agg(r.valeur #>> '{}' order by r.rang)
                                    from public.reponses r
                                    where r.question_id = q.id and r.participant_id = moi.id), '[]'::jsonb));
      end if;
    end if;
    -- Atelier à son rythme : étapes, chiffres collectifs, rendu projeté (JAMAIS de pseudo)
    if q.type = 'atelier' then
      resultat := resultat || jsonb_build_object(
        'question', (resultat->'question') || jsonb_build_object(
          'etapes',      public.atelier_etapes_json(q.id),
          'explication', q.explication),     -- consigne générale (facultative, pas secrète)
        'atelier',  public.atelier_chiffres(s.id, q.id),
        'rendu_projete', (select jsonb_build_object('texte', r.texte, 'etape_titre', e.titre)
                          from public.rendus_atelier r
                          join public.etapes_session e on e.id = r.etape_id
                          where r.id = s.rendu_projete_id and e.question_id = q.id));
      if not formateur then
        select * into ma_prog from public.progression_atelier
         where question_id = q.id and participant_id = moi.id;
        resultat := resultat || jsonb_build_object(
          'ma_progression', jsonb_build_object(
            'etape',    coalesce(ma_prog.etape, 1),
            'termine',  coalesce(ma_prog.termine, false),
            'bloque',   ma_prog.bloque_depuis is not null,
            'en_route', coalesce(ma_prog.en_route, false)),
          'mes_rendus', coalesce((select jsonb_object_agg(r.etape_id, r.texte)
                                  from public.rendus_atelier r
                                  join public.etapes_session e on e.id = r.etape_id
                                  where r.participant_id = moi.id and e.question_id = q.id), '{}'::jsonb));
      end if;
    end if;
    if s.etat = 'resultats' then
      resultat := resultat || jsonb_build_object(
        'resultats', public.resultats_question(q.id, p_vue),
        -- Moment prévu par le formateur après cette question ; sinon, célébration
        -- automatique si au moins 80 % de la salle a trouvé à un QCM.
        'celebration', coalesce(
          (select c->>'message' from jsonb_array_elements(s.celebrations) c
           where (c->>'apres_question')::int = q.ordre limit 1),
          case when q.type in ('qcm', 'qcm_multiple')
                and (select count(*) filter (where r.est_correcte) * 100 >= 80 * count(*) and count(*) > 0
                     from public.reponses r where r.question_id = q.id)
               then (array['Bravo à toute la salle !',
                           'Belle réussite collective !',
                           'La salle a vu juste !',
                           'Quelle équipe : bravo à tous !'])[1 + (q.ordre - 1) % 4]
          end));
    end if;
  end if;

  if s.etat in ('bilan', 'terminee') then
    resultat := resultat || jsonb_build_object('bilan', public.bilan_session(s.id));
    -- Score PERSONNEL : uniquement pour le participant lui-même (jamais le formateur,
    -- jamais celui d'un autre : il est calculé ici à partir de `moi`, sans fonction dédiée).
    -- Plusieurs réponses à une même question ouverte ne comptent qu'une fois.
    if not formateur then
      resultat := resultat || jsonb_build_object('mon_score', jsonb_build_object(
        'questions_posees', (select count(*) from public.questions_session
                             where session_id = s.id and ouverte_le is not null),
        'reponses_donnees', (select count(distinct question_id) from public.reponses where participant_id = moi.id),
        'qcm_poses',        (select count(*) from public.questions_session
                             where session_id = s.id and type in ('qcm', 'qcm_multiple') and fermee_le is not null),
        'qcm_justes',       (select count(*) from public.reponses r
                             join public.questions_session qq on qq.id = r.question_id
                             where r.participant_id = moi.id and qq.type in ('qcm', 'qcm_multiple')
                               and r.est_correcte),
        'qcm_presque',      (select count(*) from public.reponses r
                             join public.questions_session qq on qq.id = r.question_id
                             where r.participant_id = moi.id and qq.type = 'qcm_multiple'
                               and not coalesce(r.est_correcte, false)
                               and public.indices_tries(r.valeur) <@ public.indices_tries(qq.bonnes_reponses)),
        'contribution',     (select count(distinct question_id) + count(distinct question_id) filter (where est_correcte)
                             from public.reponses where participant_id = moi.id)));
    end if;
  end if;

  -- Rapport par email : seulement pour le participant, en fin de quiz (jamais pour le formateur).
  if s.etat in ('bilan', 'terminee') and not formateur then
    resultat := resultat || jsonb_build_object('rapport', (
      select jsonb_build_object(
        'propose',              (g.regles->>'propose')::boolean,
        'newsletter_proposee',  (g.regles->>'newsletter_proposee')::boolean,
        'url_confidentialite',  g.regles->'url_confidentialite',
        'deja_demande',         d.id is not null,
        'email_masque',         case when d.id is null then null
                                     else left(d.email, 1) || '***' || substr(d.email, position('@' in d.email)) end)
      from (select public.rapport_regles(s.id) as regles) g
      left join public.demandes_rapport d on d.participant_id = moi.id));
  end if;

  return resultat;
end $$;

-- -----------------------------------------------------------------------------
-- infos_session : dernière définition 20261205000023 + `organisateur`
-- -----------------------------------------------------------------------------
create or replace function public.infos_session(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.sessions;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
begin
  select * into s from public.sessions where code = v_code and etat <> 'terminee';
  if not found then
    if exists (select 1 from public.quiz where code = v_code) then
      raise exception 'Le quiz n''a pas encore commencé. Attends le signal de ton formateur, puis réessaie.'
        using errcode = 'P0001';
    end if;
    raise exception 'Aucun quiz en cours avec ce code. Vérifie les lettres affichées à l''écran.'
      using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'session_id',  s.id,
    'titre',       s.titre,
    'mode_tables', s.mode_tables,
    'charte',      s.charte,
    'organisateur', s.organisateur,
    'tables', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nom', t.nom) order by t.ordre)
                        from public.tables_salle t where t.session_id = s.id), '[]'::jsonb)
  );
end $$;

-- -----------------------------------------------------------------------------
-- charte_par_code : dernière définition 20261205000023 + `organisateur`
-- -----------------------------------------------------------------------------
create or replace function public.charte_par_code(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  s public.sessions;
  qz public.quiz;
begin
  select * into s from public.sessions where code = v_code and etat <> 'terminee';
  if found then
    return public.charte_ou_organisateur(s.charte, s.organisateur);
  end if;
  select * into qz from public.quiz where code = v_code;
  if not found then
    raise exception 'Aucun quiz avec ce code. Vérifie les lettres affichées à l''écran.' using errcode = 'P0002';
  end if;
  return public.charte_ou_organisateur(
    case when qz.charte_id is null then null else public.charte_format_session(qz.charte_id) end,
    case when qz.charte_id is null
         then public.organisateur_format_session(qz.logo_organisateur, qz.logo_organisateur_fonce, qz.taille_logo_organisateur) end);
end $$;
