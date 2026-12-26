-- =============================================================================
-- Slides et questions dans un seul déroulé (étape 1, 26/12/2026). Voir docs/SPEC-SLIDES.md.
-- =============================================================================
-- Le quiz garde ses questions telles quelles. Un support (l'export HTML de Claude) s'ajoute À CÔTÉ :
--   - `supports` : le support d'un quiz (fichier privé, liste des slides, place de chaque slide) ;
--   - `supports_session` : la copie figée au lancement, plus la slide montrée en ce moment ;
--   - `sessions.sur_diapos` : vrai pendant les slides (le téléphone affiche « Regarde l'écran »).
-- Montrer une slide ne touche JAMAIS à une question ni à une réponse. Sans support, rien ne change.
--
-- Place d'une slide : `apres` = identifiant de la question qui la précède (null = avant la première question).
-- Une question déplacée emmène donc les slides qui la suivent, même si elle est déplacée depuis Claude.

create table public.supports (
  quiz_id     uuid primary key references public.quiz (id) on delete cascade,
  nom         text not null check (char_length(nom) between 1 and 200),
  fichier     text not null check (char_length(fichier) between 1 and 300),   -- chemin dans le stockage privé « supports »
  -- [{ cle, titre, notes, pas, apres, masquee, notes_modifiees }] dans l'ordre du déroulé
  diapos      jsonb not null check (jsonb_typeof(diapos) = 'array' and jsonb_array_length(diapos) between 1 and 500),
  modifie_le  timestamptz not null default now()
);

create table public.supports_session (
  session_id  uuid primary key references public.sessions (id) on delete cascade,
  nom         text not null,
  fichier     text not null,
  diapos      jsonb not null,          -- slides non masquées ; `apres` = numéro de la question qui précède (0 = aucune)
  cle         text,                    -- slide montrée (ou « prets » : écran « Prêts ? » avant une question)
  pas         int not null default 0,  -- nombre d'apparitions déjà jouées sur cette slide
  avant       int,                     -- écran « Prêts ? » : numéro de la question qui va s'ouvrir
  etape       text,                    -- étape de la session quand la slide a été montrée
  numero      bigint not null default 0 -- compteur partagé par les fenêtres : un message plus ancien est ignoré
);

alter table public.supports enable row level security;
alter table public.supports_session enable row level security;

-- Un support ne se voit que par son auteur (pas même par un administrateur).
create policy "formateur gère ses supports" on public.supports
  for all to authenticated
  using (exists (select 1 from public.quiz q where q.id = quiz_id and q.formateur_id = auth.uid()))
  with check (public.est_formateur() and exists (select 1 from public.quiz q where q.id = quiz_id and q.formateur_id = auth.uid())
              and split_part(fichier, '/', 1) = auth.uid()::text);
create policy "formateur lit le support de sa session" on public.supports_session
  for select to authenticated using (public.anime_session(session_id));

revoke all on public.supports, public.supports_session from anon, authenticated;
grant select, insert, update, delete on public.supports to authenticated;
grant select on public.supports_session to authenticated;

alter table public.sessions add column sur_diapos boolean not null default false;

-- Dès que la session change d'étape (question ouverte, résultats, bilan…), on quitte les slides.
create or replace function public.quitter_diapos()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.etat is distinct from old.etat or new.question_courante_id is distinct from old.question_courante_id then
    new.sur_diapos := false;
  end if;
  return new;
end $$;
create trigger sessions_quitter_diapos before update on public.sessions
  for each row execute function public.quitter_diapos();

-- Copie figée au lancement. Appelée par lancer_session, jamais directement.
create or replace function public.copier_support(p_quiz uuid, p_session uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  su     public.supports;
  d      jsonb;
  rang   int;
  dernier int := 0;
  liste  jsonb := '[]'::jsonb;
begin
  select * into su from public.supports where quiz_id = p_quiz;
  if not found then return; end if;
  for d in select value from jsonb_array_elements(su.diapos) with ordinality order by ordinality loop
    if d->>'apres' is null then
      rang := 0;
    else
      select t.n into rang from (select id, row_number() over (order by ordre) n from public.questions where quiz_id = p_quiz) t
       where t.id::text = d->>'apres';
      -- La question a disparu (supprimée depuis Claude, par exemple) : la slide suit la précédente.
      rang := coalesce(rang, dernier);
    end if;
    dernier := rang;
    if not coalesce((d->>'masquee')::boolean, false) then
      liste := liste || jsonb_build_object('cle', d->'cle', 'titre', d->'titre', 'notes', d->'notes', 'pas', d->'pas', 'apres', rang);
    end if;
  end loop;
  if jsonb_array_length(liste) = 0 then return; end if;
  insert into public.supports_session (session_id, nom, fichier, diapos) values (p_session, su.nom, su.fichier, liste);
end $$;
revoke execute on function public.copier_support(uuid, uuid), public.quitter_diapos() from public, anon, authenticated;

-- Montrer une slide, l'écran « Prêts ? » ou revenir à l'étape de la session (p_cle null).
-- La position est absolue : un double clic ou un message en double ne fait rien sauter.
create or replace function public.montrer_diapo(
  p_session uuid, p_etape text, p_cle text, p_pas int default 0, p_avant int default null, p_numero bigint default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.sessions := public.verifier_animateur(p_session);
begin
  select * into s from public.sessions where id = s.id for update;
  if p_etape <> public.etape_session(s) then
    raise exception 'La session a déjà avancé depuis un autre écran : rien n''a été changé.'
      using errcode = '55000', hint = 'etape_depassee';
  end if;
  if s.etat not in ('attente', 'resultats') then
    raise exception 'Termine d''abord la question en cours.' using errcode = '55000';
  end if;
  update public.supports_session
     set cle = p_cle, pas = greatest(coalesce(p_pas, 0), 0), avant = p_avant, etape = p_etape,
         numero = greatest(numero + 1, coalesce(p_numero, 0))
   where session_id = s.id
     and (p_cle is null or p_cle = 'prets' or exists (select 1 from jsonb_array_elements(diapos) d where d->>'cle' = p_cle));
  if not found then
    raise exception 'Cette slide est introuvable.' using errcode = 'P0002';
  end if;
  -- Les téléphones ne sont prévenus qu'à l'entrée et à la sortie des slides, pas à chaque clic.
  if s.sur_diapos is distinct from (p_cle is not null) then
    update public.sessions set sur_diapos = (p_cle is not null) where id = s.id;
  end if;
end $$;

-- Aller à une question du déroulé : déjà posée, on montre ses résultats (rien n'est effacé) ; jamais posée, elle s'ouvre.
create or replace function public.aller_question(p_session uuid, p_etape text, p_ordre int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.sessions := public.verifier_animateur(p_session);
  q public.questions_session;
begin
  select * into s from public.sessions where id = s.id for update;
  if p_etape <> public.etape_session(s) then
    raise exception 'La session a déjà avancé depuis un autre écran : rien n''a été changé.'
      using errcode = '55000', hint = 'etape_depassee';
  end if;
  if s.etat not in ('attente', 'resultats') then
    raise exception 'Termine d''abord la question en cours.' using errcode = '55000';
  end if;
  select * into q from public.questions_session where session_id = s.id and ordre = p_ordre;
  if not found then
    raise exception 'Cette question n''appartient pas à cette session.' using errcode = 'P0002';
  end if;
  if q.fermee_le is null then
    return public.ouvrir_question(s.id, q.id);
  end if;
  perform public.afficher_resultats_question(s.id, q.id);
  update public.sessions set sur_diapos = false where id = s.id;  -- déjà sur cette question : le déclencheur ne voit rien changer
  return public.etat_session(s.id);
end $$;

-- Fichiers de supports du formateur qui ne servent plus (ni quiz, ni session en cours) : son navigateur les efface.
create or replace function public.supports_inutiles()
returns setof text language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_formateur() then return; end if;
  return query
    select o.name::text from storage.objects o
     where o.bucket_id = 'supports' and split_part(o.name, '/', 1) = auth.uid()::text
       and o.created_at < now() - interval '1 day'      -- un import en cours d'édition n'est pas encore enregistré
       and not exists (select 1 from public.supports x where x.fichier = o.name)
       and not exists (select 1 from public.supports_session x join public.sessions s on s.id = x.session_id
                       where x.fichier = o.name and s.etat <> 'terminee');
end $$;

revoke execute on function public.montrer_diapo(uuid, text, text, int, int, bigint), public.aller_question(uuid, text, int),
  public.supports_inutiles() from public, anon;
grant execute on function public.montrer_diapo(uuid, text, text, int, int, bigint), public.aller_question(uuid, text, int),
  public.supports_inutiles() to authenticated;

-- -----------------------------------------------------------------------------
-- lancer_session : fige aussi le support ; un quiz sans question se lance s'il a des slides.
-- etat_session : dit si on est sur les slides. (Reste identique à la dernière version.)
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
  if not exists (select 1 from public.questions where quiz_id = qz.id)
     and not exists (select 1 from public.supports where quiz_id = qz.id) then
    raise exception 'Ajoute au moins une question ou un support avant de lancer le quiz.' using errcode = '22023';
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
     libelle_min, libelle_max, duree_secondes, explication, image_question, images_choix, max_reponses,
     exercice, solution, corrections, deux_tours)
  select s.id, row_number() over (order by ordre), type, enonce, choix, bonne_reponse, bonnes_reponses,
         annoncer_nombre, libelle_min, libelle_max, duree_secondes, explication, image_question, images_choix,
         max_reponses, p.prepare -> 'contenu', p.prepare -> 'solution', p.prepare -> 'corrections', deux_tours
  from public.questions q
  cross join lateral (select public.preparer_exercice(q.type, q.exercice) as prepare) p
  where q.quiz_id = qz.id;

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

  perform public.copier_support(qz.id, s.id);

  return jsonb_build_object('session_id', s.id, 'code', s.code);
end $$;

CREATE OR REPLACE FUNCTION public.etat_session(p_session uuid, p_vue text DEFAULT 'auto'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'sur_diapos',      s.sur_diapos,        -- vrai : la salle regarde une slide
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

  -- Mode compétition : premières places visibles par tous (voir classement_premiers) ; rang et score personnels pour le participant.
  -- Seules les questions fermées comptent (les points d'une question ouverte trahiraient la bonne réponse).
  if s.mode_competition then
    resultat := resultat || jsonb_build_object('competition', jsonb_build_object(
      'affichage',  s.affichage,
      'top',        public.classement_premiers(s.id),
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
        'exercice',       q.exercice,            -- contenu mélangé ; la solution n'est jamais ici
        'nb_bonnes',      case when q.type = 'qcm_multiple' and q.annoncer_nombre
                               then cardinality(q.bonnes_reponses) end,
        'libelle_min',    q.libelle_min,
        'libelle_max',    q.libelle_max,
        'duree_secondes', q.duree_secondes,
        'ouverte_le',     case when q.phase = 'vote2' then q.phase_le else q.ouverte_le end,
        'fin_reponses_le', s.fin_reponses_le,
        'max_reponses',   q.max_reponses,
        'phase',          q.phase,               -- QCM à deux votes : vote1, discussion ou vote2
        'phase_le',       q.phase_le,
        -- Nombre de PERSONNES ayant répondu ; le total des réponses est à part
        'nb_reponses',    (select count(distinct participant_id) from public.reponses
                           where question_id = q.id and (s.etat <> 'question' or q.phase is distinct from 'vote2' or tour = 2)),
        'nb_reponses_total', (select count(*) from public.reponses where question_id = q.id)
      ));
    if not formateur then
      resultat := resultat || jsonb_build_object(
        'a_repondu', case when q.type = 'ouverte'
                          then (select count(*) from public.reponses
                                where question_id = q.id and participant_id = moi.id) >= q.max_reponses
                          else exists (select 1 from public.reponses
                                       where question_id = q.id and participant_id = moi.id
                                         and (s.etat <> 'question' or q.phase is distinct from 'vote2' or tour = 2)) end);
      if q.phase in ('discussion', 'vote2') and s.etat = 'question' then
        resultat := resultat || jsonb_build_object('mon_premier_vote', (
          select case when tour = 1 then (valeur #>> '{}')::smallint else premier_vote end
          from public.reponses where question_id = q.id and participant_id = moi.id));
      end if;
      if q.type = 'ouverte' then
        resultat := resultat || jsonb_build_object(
          'mes_reponses', coalesce((select jsonb_agg(r.valeur #>> '{}' order by r.rang)
                                    from public.reponses r
                                    where r.question_id = q.id and r.participant_id = moi.id), '[]'::jsonb));
      end if;
    end if;
    -- Premier vote clos : sa répartition aide le formateur à choisir la suite. Jamais envoyée aux participants.
    if formateur and s.etat = 'question' and q.phase = 'discussion' then
      resultat := resultat || jsonb_build_object('premier_vote', (
        select jsonb_build_object(
          'bonne_reponse', q.bonne_reponse,
          'repartition',   (select jsonb_agg((select count(*)::int from public.reponses r
                                              where r.question_id = q.id and (r.valeur #>> '{}')::int = i.idx) order by i.idx)
                            from generate_series(0, array_length(q.choix, 1) - 1) as i(idx)),
          'taux',          round(100.0 * count(*) filter (where (r.valeur #>> '{}')::int = q.bonne_reponse) / nullif(count(*), 0)),
          'nb_certains',   count(*) filter (where r.certitude = 3))
        from public.reponses r where r.question_id = q.id));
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
        -- automatique si la salle a au moins 80 % de réussite.
        'celebration', coalesce(
          (select c->>'message' from jsonb_array_elements(s.celebrations) c
           where (c->>'apres_question')::int = q.ordre limit 1),
          case when public.a_bonne_reponse(q.type)
                and (select coalesce(sum(coalesce(r.score, case when r.est_correcte then 1 else 0 end)), 0) * 100 >= 80 * count(*) and count(*) > 0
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
    -- Un atelier n'est pas une question : il compte en étapes (etapes_posees, etapes_faites).
    if not formateur then
      resultat := resultat || jsonb_build_object('mon_score', jsonb_build_object(
        'questions_posees', (select count(*) from public.questions_session
                             where session_id = s.id and ouverte_le is not null and type <> 'atelier'),
        'reponses_donnees', (select count(distinct question_id) from public.reponses where participant_id = moi.id),
        'etapes_posees',    (select count(*) from public.etapes_session e
                             join public.questions_session qq on qq.id = e.question_id
                             where qq.session_id = s.id and qq.ouverte_le is not null),
        'etapes_faites',    (select coalesce(sum(case when pa.termine then n.nb else least(pa.etape - 1, n.nb) end), 0)::int
                             from public.progression_atelier pa
                             join public.questions_session qq on qq.id = pa.question_id and qq.ouverte_le is not null
                             cross join lateral (select count(*)::int nb from public.etapes_session where question_id = qq.id) n
                             where pa.participant_id = moi.id),
        'qcm_poses',        (select count(*) from public.questions_session
                             where session_id = s.id and public.a_bonne_reponse(type) and fermee_le is not null),
        'qcm_justes',       (select count(*) from public.reponses r
                             join public.questions_session qq on qq.id = r.question_id
                             where r.participant_id = moi.id and public.a_bonne_reponse(qq.type)
                               and r.est_correcte),
        'qcm_presque',      (select count(*) from public.reponses r
                             join public.questions_session qq on qq.id = r.question_id
                             where r.participant_id = moi.id
                               and not coalesce(r.est_correcte, false)
                               and case when qq.type = 'qcm_multiple'
                                        then public.indices_tries(r.valeur) <@ public.indices_tries(qq.bonnes_reponses)
                                        else coalesce(r.score, 0) > 0 end),
        'contribution',     (select trim_scale(count(distinct question_id)
                                    + round(coalesce(sum(coalesce(score, case when est_correcte then 1 else 0 end)), 0), 1))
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
end $function$;

-- Temps réel : la régie et la projection suivent la slide montrée.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.supports_session;
  end if;
end $$;

-- Stockage PRIVÉ : un support peut contenir des informations de clients. Aucune adresse publique.
do $do$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    raise notice 'Pas de schéma storage : partie stockage ignorée (base de test).';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('supports', 'supports', false, 41943040, array['text/html'])
  on conflict (id) do update set public = false, file_size_limit = 41943040, allowed_mime_types = array['text/html'];
  execute $p$create policy "formateur lit ses supports" on storage.objects
    for select to authenticated
    using (bucket_id = 'supports' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute $p$create policy "formateur dépose ses supports" on storage.objects
    for insert to authenticated
    with check (bucket_id = 'supports' and public.est_formateur() and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute $p$create policy "formateur supprime ses supports" on storage.objects
    for delete to authenticated
    using (bucket_id = 'supports' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
end
$do$;
