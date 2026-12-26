-- =============================================================================
-- Deuxième livraison des exercices (voir docs/SPEC-EXERCICES.md) :
--   A. la chasse à l'erreur (type `erreur`) ;
--   B. « voter, discuter, revoter » (option `deux_tours` d'un QCM à une bonne réponse).
-- =============================================================================
-- A. `questions.exercice` = { "source": "notes de départ (facultatif)",
--      "passages": [{ "texte": "…", "erreur": true, "correction": "…" }, …] }
--    La salle reçoit { "source", "passages": [textes], "nb": nombre d'erreurs }.
--    `solution` = indices des passages faux ; `corrections` = leur correction, dans le même
--    ordre. Les deux restent dans la base jusqu'à la fermeture. Réponse : `nb` indices
--    (null = pas trouvé). Tout le reste (note partielle, jauge, points) suit les autres exercices.
-- B. La question reste à l'état « question » et passe par trois phases :
--      vote1 → discussion (rien n'est révélé, plus de compte à rebours) → vote2 → résultats.
--    `piloter_session` : fermer_question clôt le premier vote ; relancer_vote ouvre le second ;
--    fermer_question pendant la discussion montre les résultats sans revoter.
--    Qui ne revote pas garde son premier vote. La répartition du premier vote n'est donnée
--    qu'au formateur (régie) avant la fermeture.
-- =============================================================================

alter table public.questions
  add column deux_tours boolean not null default false;
alter table public.questions_session
  add column corrections jsonb,
  add column deux_tours  boolean not null default false,
  add column phase       text check (phase in ('vote1', 'discussion', 'vote2')),
  add column phase_le    timestamptz;
alter table public.reponses
  add column certitude          smallint check (certitude between 1 and 3),
  add column tour               smallint not null default 1 check (tour in (1, 2)),
  add column premier_vote       smallint,
  add column premiere_certitude smallint;

-- -----------------------------------------------------------------------------
-- Familles de types : une seule liste à compléter pour les prochains exercices
-- -----------------------------------------------------------------------------
create or replace function public.est_exercice(p_type public.type_question)
returns boolean language sql immutable set search_path = '' as $$
  select p_type in ('trous', 'relier', 'classer', 'erreur');
$$;

create or replace function public.a_bonne_reponse(p_type public.type_question)
returns boolean language sql immutable set search_path = '' as $$
  select p_type in ('qcm', 'qcm_multiple') or public.est_exercice(p_type);
$$;

-- -----------------------------------------------------------------------------
-- Contenu valide ? (toujours vrai ou faux, jamais d'erreur ni de NULL)
-- -----------------------------------------------------------------------------
create or replace function public.exercice_valide(p_type text, p jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  mots    text[];
  intrus  text[];
  gauches text[];
  droites text[];
  cases   text[];
  cartes  text[];
  n       int;
  passages  text[];
  nb_erreurs int;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return false; end if;

  if p_type = 'trous' then
    if jsonb_typeof(p -> 'texte') is distinct from 'string'
       or jsonb_typeof(p -> 'intrus') is distinct from 'array'
       or char_length(p ->> 'texte') > 500
       or regexp_replace(p ->> 'texte', '\[[^][]+\]', '', 'g') ~ '[][]' then return false; end if;
    select coalesce(array_agg(lower(btrim(m[1]))), '{}') into mots
      from regexp_matches(p ->> 'texte', '\[([^][]+)\]', 'g') m;
    if exists (select 1 from jsonb_array_elements(p -> 'intrus') e where jsonb_typeof(e) <> 'string') then return false; end if;
    select coalesce(array_agg(lower(btrim(e))), '{}') into intrus from jsonb_array_elements_text(p -> 'intrus') e;
    return cardinality(mots) between 1 and 5
       and cardinality(intrus) between 0 and 2
       and cardinality(mots) + cardinality(intrus) >= 2
       and not exists (select 1 from unnest(mots || intrus) t where char_length(t) not between 1 and 40)
       and not (mots && intrus)
       and (select count(distinct t) from unnest(intrus) t) = cardinality(intrus)
       -- des étiquettes toutes identiques ne demandent aucune réflexion
       and (select count(distinct t) from unnest(mots || intrus) t) >= 2;

  elsif p_type = 'relier' then
    if jsonb_typeof(p -> 'paires') is distinct from 'array'
       or exists (select 1 from jsonb_array_elements(p -> 'paires') e
                  where jsonb_typeof(e -> 'gauche') is distinct from 'string'
                     or jsonb_typeof(e -> 'droite') is distinct from 'string') then return false; end if;
    select coalesce(array_agg(lower(btrim(e ->> 'gauche'))), '{}'), coalesce(array_agg(lower(btrim(e ->> 'droite'))), '{}')
      into gauches, droites from jsonb_array_elements(p -> 'paires') e;
    n := cardinality(gauches);
    return n between 3 and 5
       and not exists (select 1 from unnest(gauches) t where char_length(t) not between 1 and 40)
       and not exists (select 1 from unnest(droites) t where char_length(t) not between 1 and 80)
       and (select count(distinct t) from unnest(gauches) t) = n
       and (select count(distinct t) from unnest(droites) t) = n;

  elsif p_type = 'classer' then
    if jsonb_typeof(p -> 'cases') is distinct from 'array'
       or jsonb_typeof(p -> 'cartes') is distinct from 'array'
       or exists (select 1 from jsonb_array_elements(p -> 'cases') e where jsonb_typeof(e) <> 'string')
       or exists (select 1 from jsonb_array_elements(p -> 'cartes') e
                  where jsonb_typeof(e -> 'texte') is distinct from 'string'
                     or jsonb_typeof(e -> 'case') is distinct from 'number') then return false; end if;
    select coalesce(array_agg(lower(btrim(e))), '{}') into cases from jsonb_array_elements_text(p -> 'cases') e;
    select coalesce(array_agg(lower(btrim(e ->> 'texte'))), '{}') into cartes from jsonb_array_elements(p -> 'cartes') e;
    n := cardinality(cases);
    return n between 2 and 3
       and cardinality(cartes) between 3 and 8
       and not exists (select 1 from unnest(cases) t where char_length(t) not between 1 and 30)
       and not exists (select 1 from unnest(cartes) t where char_length(t) not between 1 and 80)
       and (select count(distinct t) from unnest(cases) t) = n
       and (select count(distinct t) from unnest(cartes) t) = cardinality(cartes)
       and not exists (select 1 from jsonb_array_elements(p -> 'cartes') e
                       where (e ->> 'case') !~ '^[0-9]$' or (e ->> 'case')::numeric >= n);

  elsif p_type = 'erreur' then
    if jsonb_typeof(p -> 'source') is distinct from 'string'
       or char_length(p ->> 'source') > 400
       or jsonb_typeof(p -> 'passages') is distinct from 'array'
       or exists (select 1 from jsonb_array_elements(p -> 'passages') e
                  where jsonb_typeof(e -> 'texte') is distinct from 'string'
                     or jsonb_typeof(e -> 'erreur') is distinct from 'boolean') then return false; end if;
    -- Chaque erreur a sa correction ; un passage juste n'en a pas besoin
    if exists (select 1 from jsonb_array_elements(p -> 'passages') e
               where (e ->> 'erreur')::boolean
                 and (jsonb_typeof(e -> 'correction') is distinct from 'string'
                      or char_length(btrim(e ->> 'correction')) not between 1 and 120)) then return false; end if;
    select coalesce(array_agg(lower(btrim(e ->> 'texte'))), '{}'), count(*) filter (where (e ->> 'erreur')::boolean)
      into passages, nb_erreurs from jsonb_array_elements(p -> 'passages') e;
    n := cardinality(passages);
    return n between 3 and 8
       and nb_erreurs between 1 and least(4, n - 1)
       and not exists (select 1 from unnest(passages) t where char_length(t) not between 1 and 160)
       and (select count(distinct t) from unnest(passages) t) = n;
  end if;
  return false;
end $$;

alter table public.questions drop constraint exercice_coherent;
alter table public.questions add constraint exercice_coherent check (
  case when public.est_exercice(type)
       then public.exercice_valide(type::text, exercice)
       else exercice is null end
);
-- Deux votes : seulement pour un QCM qui a UNE bonne réponse
alter table public.questions add constraint deux_tours_coherent check (not deux_tours or type = 'qcm');

-- -----------------------------------------------------------------------------
-- Préparation au lancement : un texte à relire n'est jamais mélangé
-- -----------------------------------------------------------------------------
create or replace function public.preparer_exercice(p_type public.type_question, p jsonb)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  bons      text[];
  elements  text[];   -- ce que l'on mélange (étiquettes, définitions ou cartes)
  ordre     int[];    -- position dans la liste mélangée → position d'origine
  solution  jsonb;
  essai     int := 0;
begin
  if not public.est_exercice(p_type) then return '{}'::jsonb; end if;

  if p_type = 'erreur' then
    return (
      select jsonb_build_object(
        'contenu', jsonb_build_object('source', btrim(p ->> 'source'),
                                      'passages', jsonb_agg(btrim(e ->> 'texte') order by o),
                                      'nb', count(*) filter (where (e ->> 'erreur')::boolean)),
        'solution',    jsonb_agg(o - 1 order by o) filter (where (e ->> 'erreur')::boolean),
        'corrections', jsonb_agg(btrim(e ->> 'correction') order by o) filter (where (e ->> 'erreur')::boolean))
      from jsonb_array_elements(p -> 'passages') with ordinality t(e, o));
  end if;

  if p_type = 'trous' then
    select array_agg(btrim(m[1])) into bons from regexp_matches(p ->> 'texte', '\[([^][]+)\]', 'g') m;
    select bons || coalesce(array_agg(btrim(e)), '{}') into elements from jsonb_array_elements_text(p -> 'intrus') e;
  elsif p_type = 'relier' then
    select array_agg(btrim(e ->> 'droite') order by o) into elements
      from jsonb_array_elements(p -> 'paires') with ordinality t(e, o);
  else
    select array_agg(btrim(e ->> 'texte') order by o) into elements
      from jsonb_array_elements(p -> 'cartes') with ordinality t(e, o);
  end if;

  -- On recommence si le hasard redonne l'ordre d'origine : il livrerait la solution
  loop
    select array_agg(i order by random()) into ordre from generate_series(1, cardinality(elements)) i;
    essai := essai + 1;
    exit when essai >= 20 or ordre <> array(select generate_series(1, cardinality(elements)));
  end loop;

  if p_type = 'classer' then
    select jsonb_agg((p -> 'cartes' -> (o.i - 1) ->> 'case')::int order by o.rang) into solution
      from unnest(ordre) with ordinality o(i, rang);
    return jsonb_build_object(
      'contenu', jsonb_build_object(
        'cases',  (select jsonb_agg(btrim(e) order by o) from jsonb_array_elements_text(p -> 'cases') with ordinality t(e, o)),
        'cartes', (select jsonb_agg(elements[o.i] order by o.rang) from unnest(ordre) with ordinality o(i, rang))),
      'solution', solution);
  end if;

  -- Trous et relier : pour chaque trou ou élément de gauche, où se trouve le bon élément mélangé ?
  select jsonb_agg(o.rang - 1 order by o.i) into solution
    from unnest(ordre) with ordinality o(i, rang)
   where p_type = 'relier' or o.i <= cardinality(bons);
  if p_type = 'trous' then
    return jsonb_build_object(
      'contenu', jsonb_build_object(
        'segments',   to_jsonb(regexp_split_to_array(p ->> 'texte', '\[[^][]+\]')),
        'etiquettes', (select jsonb_agg(elements[o.i] order by o.rang) from unnest(ordre) with ordinality o(i, rang))),
      'solution', solution);
  end if;
  return jsonb_build_object(
    'contenu', jsonb_build_object(
      'gauche', (select jsonb_agg(btrim(e ->> 'gauche') order by o) from jsonb_array_elements(p -> 'paires') with ordinality t(e, o)),
      'droite', (select jsonb_agg(elements[o.i] order by o.rang) from unnest(ordre) with ordinality o(i, rang))),
    'solution', solution);
end $$;

-- -----------------------------------------------------------------------------
-- Correction. Chasse à l'erreur : l'ordre des passages marqués ne compte pas.
-- -----------------------------------------------------------------------------
create or replace function public.elements_justes(p_type public.type_question, p_exercice jsonb, p_solution jsonb, p_valeur jsonb)
returns boolean[] language sql immutable set search_path = '' as $$
  select array_agg(coalesce(
           case when p_type = 'erreur' then p_valeur @> bon
                when p_type = 'trous'
                then lower(p_exercice -> 'etiquettes' ->> (p_valeur ->> (o::int - 1))::int)
                   = lower(p_exercice -> 'etiquettes' ->> (bon #>> '{}')::int)
                else (p_valeur ->> (o::int - 1))::int = (bon #>> '{}')::int end, false) order by o)
  from jsonb_array_elements(p_solution) with ordinality t(bon, o);
$$;

create or replace function public.texte_exercice(p_type public.type_question, p_exercice jsonb, p_valeur jsonb)
returns text language sql immutable set search_path = '' as $$
  select string_agg(
           case p_type
             when 'trous'  then coalesce(p_exercice -> 'etiquettes' ->> (v #>> '{}')::int, '…')
             when 'erreur' then coalesce(p_exercice -> 'passages' ->> (v #>> '{}')::int, '…')
             when 'relier' then (p_exercice -> 'gauche' ->> (o::int - 1)) || ' = ' || coalesce(p_exercice -> 'droite' ->> (v #>> '{}')::int, '…')
             else (p_exercice -> 'cartes' ->> (o::int - 1)) || ' = ' || coalesce(p_exercice -> 'cases' ->> (v #>> '{}')::int, '…') end,
           ' ; ' order by o)
  from jsonb_array_elements(p_valeur) with ordinality t(v, o);
$$;

create or replace function public.poids_max_question(p_type public.type_question)
returns int language sql immutable set search_path = '' as $$
  select case when p_type = 'atelier' then 0
              when public.a_bonne_reponse(p_type) then 2
              else 1 end;
$$;

create or replace function public.calculer_points_question(p_question uuid)
returns void language sql volatile security definer set search_path = '' as $$
  update public.reponses r
     set points = case
           when q.type in ('qcm', 'qcm_multiple') then
             case when coalesce(r.est_correcte, false)
                  then least(1000, greatest(500,
                         500 + round(500 * (1 - least(1::numeric, r.temps_ms / 1000.0 / greatest(q.duree_secondes, 1))))::int))
                  else 0 end
           when public.est_exercice(q.type) then
             round(coalesce(r.score, 0) * least(1000, greatest(500,
               500 + round(500 * (1 - least(1::numeric, r.temps_ms / 1000.0 / greatest(q.duree_secondes, 1)))))))::int
           when q.type in ('echelle', 'nuage', 'ouverte', 'sondage', 'sondage_multiple') and r.rang = 1 then 100
           else 0 end
    from public.questions_session q
    join public.sessions s on s.id = q.session_id
   where q.id = p_question and r.question_id = q.id and s.mode_competition;
$$;

create or replace function public.corriger_question(p_question uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  q public.questions_session;
begin
  select * into q from public.questions_session where id = p_question;
  if q.type = 'qcm' then
    update public.reponses
       set est_correcte = ((valeur #>> '{}')::int = q.bonne_reponse)
     where question_id = q.id;
  elsif q.type = 'qcm_multiple' then
    update public.reponses
       set est_correcte = (public.indices_tries(valeur) = public.indices_tries(q.bonnes_reponses))
     where question_id = q.id;
  elsif public.est_exercice(q.type) then
    update public.reponses r
       set score = c.part, est_correcte = (c.part = 1)
      from (select a.id, public.score_exercice(q.type, q.exercice, q.solution, a.valeur) as part
            from public.reponses a where a.question_id = q.id) c
     where r.id = c.id;
  end if;
  perform public.calculer_points_question(q.id);
end $$;

-- -----------------------------------------------------------------------------
-- Fermeture : `terminer_question` ferme pour de bon ; `fermer_question` s'arrête à la
-- discussion quand le premier vote d'une question à deux votes vient de finir
-- -----------------------------------------------------------------------------
create or replace function public.terminer_question(p_session uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s  public.sessions := public.verifier_animateur(p_session);
  q  public.questions_session;
begin
  if s.etat <> 'question' then
    return public.etat_session(s.id);  -- idempotent : déjà fermée
  end if;
  select * into q from public.questions_session where id = s.question_courante_id;

  update public.questions_session set fermee_le = now() where id = q.id;
  perform public.corriger_question(q.id);
  update public.sessions
     set etat = 'resultats', affichage = 'resultats', fin_reponses_le = least(fin_reponses_le, now()),
         rendu_projete_id = null   -- on n'affiche plus de rendu une fois l'atelier terminé
   where id = s.id;
  return public.etat_session(s.id);
end $$;

create or replace function public.fermer_question(p_session uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s  public.sessions := public.verifier_animateur(p_session);
begin
  if s.etat = 'question' then
    -- La phase est relue et changée d'un seul geste : deux demandes simultanées ne sautent pas la discussion
    update public.questions_session set phase = 'discussion', phase_le = now()
     where id = s.question_courante_id and phase = 'vote1';
    if found then
      update public.sessions set fin_reponses_le = null where id = s.id;
      return public.etat_session(s.id);
    end if;
  end if;
  return public.terminer_question(s.id);
end $$;

create or replace function public.relancer_vote(p_session uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s  public.sessions := public.verifier_animateur(p_session);
  q  public.questions_session;
begin
  update public.questions_session set phase = 'vote2', phase_le = now()
   where id = s.question_courante_id and phase = 'discussion' and s.etat = 'question'
  returning * into q;
  if not found then
    raise exception 'Le deuxième vote s''ouvre seulement après le premier.' using errcode = '55000';
  end if;
  -- Le premier vote est gardé à part ; il reste aussi la réponse de qui ne revote pas
  update public.reponses set premier_vote = (valeur #>> '{}')::smallint, premiere_certitude = certitude
   where question_id = q.id;
  update public.sessions set fin_reponses_le = now() + make_interval(secs => q.duree_secondes) where id = s.id;
  return public.etat_session(s.id);
end $$;

create or replace function public.ouvrir_question(p_session uuid, p_question uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s  public.sessions := public.verifier_animateur(p_session);
  q  public.questions_session;
begin
  if s.etat in ('bilan', 'terminee') then
    raise exception 'Le quiz est terminé.' using errcode = '55000';
  end if;

  -- Après un retour en arrière : « Suivante » repasse d'abord par les résultats des
  -- questions déjà fermées (jamais de réouverture), puis ouvre la première jamais posée.
  if p_question is null and s.etat = 'resultats' and s.question_courante_id is not null then
    select * into q from public.questions_session
    where session_id = s.id and fermee_le is not null
      and ordre > (select c.ordre from public.questions_session c where c.id = s.question_courante_id)
    order by ordre limit 1;
    if found then
      perform public.afficher_resultats_question(s.id, q.id);
      return public.etat_session(s.id);
    end if;
  end if;

  if s.etat = 'question' then
    perform public.terminer_question(p_session);
  end if;

  if p_question is null then
    select * into q from public.questions_session
    where session_id = s.id and ouverte_le is null order by ordre limit 1;
    if not found then
      raise exception 'Toutes les questions ont été posées. Passe au bilan.' using errcode = '55000';
    end if;
  else
    select * into q from public.questions_session where id = p_question and session_id = s.id;
    if not found then
      raise exception 'Cette question n''appartient pas à cette session.' using errcode = 'P0002';
    end if;
    if q.ouverte_le is not null then
      raise exception 'Cette question a déjà été posée.' using errcode = '55000';
    end if;
  end if;

  update public.questions_session set ouverte_le = now(),
         phase = case when q.deux_tours then 'vote1' end, phase_le = case when q.deux_tours then now() end
   where id = q.id;
  update public.sessions
     set etat = 'question',
         question_courante_id = q.id,
         rendu_projete_id = null,
         affichage = 'resultats',
         fin_reponses_le = case when q.type = 'atelier' then null
                                else now() + make_interval(secs => q.duree_secondes) end
   where id = s.id;
  return public.etat_session(s.id);
end $$;

create or replace function public.passer_au_bilan(p_session uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.sessions := public.verifier_animateur(p_session);
begin
  if s.etat = 'question' then
    perform public.terminer_question(p_session);
  end if;
  perform public.calculer_mentions(p_session);
  update public.sessions set etat = 'bilan', affichage = 'resultats' where id = s.id;
  return public.etat_session(s.id);
end $$;

create or replace function public.revenir_question_precedente(p_session uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s        public.sessions;
  q        public.questions_session;
  prec     public.questions_session;
begin
  -- Verrou : une réponse qui arrive en même temps attend la fin du retour en arrière
  select * into s from public.sessions where id = p_session for update;
  if not found then
    raise exception 'Cette session n''existe plus.' using errcode = 'P0002';
  end if;
  if not (public.anime_session(s.id) or public.est_admin()) then
    raise exception 'Tu n''animes pas cette session.' using errcode = '42501';
  end if;

  if s.etat not in ('question', 'resultats') or s.question_courante_id is null then
    raise exception 'Impossible de revenir en arrière maintenant.' using errcode = '55000';
  end if;

  select * into q from public.questions_session where id = s.question_courante_id;
  select * into prec from public.questions_session
   where session_id = s.id and fermee_le is not null and ordre < q.ordre
   order by ordre desc limit 1;
  if not found then
    raise exception 'Il n''y a pas de question précédente.' using errcode = '55000';
  end if;

  if s.etat = 'question' then
    -- On annule la question ouverte : ses réponses (et les coups de cœur, via la cascade)
    -- disparaissent ; pour un atelier, progression et rendus aussi.
    update public.sessions set rendu_projete_id = null where id = s.id;
    delete from public.rendus_atelier
     where etape_id in (select e.id from public.etapes_session e where e.question_id = q.id);
    delete from public.progression_atelier where question_id = q.id;
    delete from public.reponses where question_id = q.id;
    update public.questions_session set ouverte_le = null, fermee_le = null, phase = null, phase_le = null where id = q.id;
    update public.sessions set fin_reponses_le = null where id = s.id;
  end if;

  perform public.afficher_resultats_question(s.id, prec.id);

  if public.anime_session(s.id) then
    return public.etat_session(s.id);
  end if;
  return jsonb_build_object('session_id', s.id, 'etat', 'resultats');
end $$;

-- -----------------------------------------------------------------------------
-- Pilotage : la phase fait partie de l'étape vue à l'écran (« question:<id>:vote1 »), donc un
-- double clic ne saute jamais la discussion
-- -----------------------------------------------------------------------------
create or replace function public.etape_session(s public.sessions)
returns text language sql stable set search_path = '' as $$
  select s.etat || ':' || coalesce(s.question_courante_id::text, '')
         || coalesce((select ':' || q.phase from public.questions_session q
                      where s.etat = 'question' and q.id = s.question_courante_id), '')
$$;

create or replace function public.piloter_session(p_session uuid, p_commande text, p_etape text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.sessions := public.verifier_animateur(p_session);   -- refuse si l'appelant n'anime pas la session
begin
  -- Verrou : une deuxième commande attend la fin de la première, puis voit l'étape à jour.
  select * into s from public.sessions where id = s.id for update;

  if p_etape is not null and p_etape <> public.etape_session(s) then
    raise exception 'La session a déjà avancé depuis un autre écran : rien n''a été changé.'
      using errcode = '55000', hint = 'etape_depassee';
  end if;

  case p_commande
    when 'ouvrir_question'             then return public.ouvrir_question(s.id);
    when 'fermer_question'             then return public.fermer_question(s.id);
    when 'relancer_vote'               then return public.relancer_vote(s.id);
    when 'passer_au_bilan'             then return public.passer_au_bilan(s.id);
    when 'terminer_session'            then return public.terminer_session(s.id);
    when 'revenir_question_precedente' then return public.revenir_question_precedente(s.id);
    when 'afficher_classement'         then return public.afficher_classement(s.id, true);
    when 'masquer_classement'          then return public.afficher_classement(s.id, false);
    else
      raise exception 'Commande inconnue.' using errcode = '22023';
  end case;
end $$;

-- -----------------------------------------------------------------------------
-- Lancement : corrections et option « deux votes » copiées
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

  return jsonb_build_object('session_id', s.id, 'code', s.code);
end $$;

-- -----------------------------------------------------------------------------
-- repondre : passages marqués ; QCM à deux votes = { "choix": 2, "certitude": 3 }
-- (certitude de 1 « Je devine » à 3 « Aucun doute », facultative ; un simple indice reste accepté)
-- -----------------------------------------------------------------------------
create or replace function public.repondre(p_question uuid, p_valeur jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  q       public.questions_session;
  s       public.sessions;
  moi     public.participants;
  valeur  jsonb;
  texte   text;
  nombre  int;
  indices int[];
  nb_choix int;
  v_rang  smallint := 1;
  nb_deja int;
  v_temps_ms int;
  v_tour  smallint := 1;
  v_certitude smallint;
  v_nouvelle jsonb;
begin
  select * into q from public.questions_session where id = p_question;
  if not found then
    raise exception 'Cette question n''existe plus.' using errcode = 'P0002';
  end if;
  select * into s from public.sessions where id = q.session_id for share;  -- ne se croise pas avec un retour en arrière
  select * into moi from public.participants where session_id = s.id and utilisateur_id = auth.uid();
  if not found then
    raise exception 'Tu ne participes pas à ce quiz. Rejoins-le avec son code.' using errcode = '42501';
  end if;

  if q.type = 'atelier' then
    raise exception 'Cet atelier se fait à ton rythme : avance dans les étapes.' using errcode = '55000';
  end if;

  -- 2 secondes de tolérance pour la latence du wifi
  if s.etat <> 'question' or s.question_courante_id <> q.id
     or now() > s.fin_reponses_le + interval '2 seconds' then
    raise exception 'Le temps est écoulé pour cette question.' using errcode = '55000';
  end if;

  if q.phase = 'discussion' then
    raise exception 'Le premier vote est terminé. Le deuxième s''ouvrira après la discussion.' using errcode = '55000';
  end if;
  if q.phase = 'vote2' then v_tour := 2; end if;
  if q.deux_tours and jsonb_typeof(p_valeur) = 'object' then
    if coalesce(jsonb_typeof(p_valeur -> 'certitude'), 'null') <> 'null' and (p_valeur ->> 'certitude') !~ '^[123]$' then
      raise exception 'Réponse invalide. Touche une des propositions.' using errcode = '22023';
    end if;
    v_certitude := (p_valeur ->> 'certitude')::smallint;
    p_valeur := p_valeur -> 'choix';
  end if;

  -- Validation selon le type
  case q.type
    when 'qcm', 'sondage', 'echelle' then
      begin
        nombre := (p_valeur #>> '{}')::int;
      exception when others then
        raise exception 'Réponse invalide. Touche une des propositions.' using errcode = '22023';
      end;
      if nombre is null
         or (q.type in ('qcm', 'sondage') and (nombre < 0 or nombre >= array_length(q.choix, 1)))
         or (q.type = 'echelle' and (nombre < 1 or nombre > 5)) then
        raise exception 'Réponse invalide. Touche une des propositions.' using errcode = '22023';
      end if;
      valeur := to_jsonb(nombre);
    when 'qcm_multiple', 'sondage_multiple' then
      nb_choix := array_length(q.choix, 1);
      -- Un tableau d'entiers, pas plus long que le nombre de propositions
      if jsonb_typeof(p_valeur) is distinct from 'array'
         or jsonb_array_length(p_valeur) > nb_choix
         or exists (select 1 from jsonb_array_elements(p_valeur) e where jsonb_typeof(e) <> 'number') then
        raise exception 'Réponse invalide. Touche une ou plusieurs propositions.' using errcode = '22023';
      end if;
      if jsonb_array_length(p_valeur) = 0 then
        raise exception 'Choisis au moins une réponse.' using errcode = '22023';
      end if;
      begin
        indices := public.indices_tries(p_valeur);
      exception when others then
        raise exception 'Réponse invalide. Touche une ou plusieurs propositions.' using errcode = '22023';
      end;
      if indices[1] < 0 or indices[cardinality(indices)] >= nb_choix then
        raise exception 'Réponse invalide. Touche une ou plusieurs propositions.' using errcode = '22023';
      end if;
      if (select count(distinct i) from unnest(indices) i) <> cardinality(indices) then
        raise exception 'Choisis chaque proposition une seule fois.' using errcode = '22023';
      end if;
      if q.type = 'qcm_multiple' and q.annoncer_nombre and cardinality(indices) <> cardinality(q.bonnes_reponses) then
        raise exception 'Choisis exactement % réponses.', cardinality(q.bonnes_reponses)
          using errcode = '22023';
      end if;
      valeur := to_jsonb(indices);     -- trié par ordre croissant
    when 'trous', 'relier', 'classer', 'erreur' then
      nb_choix := jsonb_array_length(q.solution);
      if jsonb_typeof(p_valeur) is distinct from 'array' then
        raise exception 'Réponse invalide. Place les éléments puis valide.' using errcode = '22023';
      end if;
      if jsonb_array_length(p_valeur) <> nb_choix
         or exists (select 1 from jsonb_array_elements(p_valeur) e
                    where jsonb_typeof(e) not in ('number', 'null')
                       or (jsonb_typeof(e) = 'number' and e::text !~ '^[0-9]{1,2}$')) then
        raise exception 'Réponse invalide. Place les éléments puis valide.' using errcode = '22023';
      end if;
      select array_agg((e #>> '{}')::int) filter (where jsonb_typeof(e) = 'number') into indices
        from jsonb_array_elements(p_valeur) e;
      if indices is null then
        raise exception 'Place au moins un élément.' using errcode = '22023';
      end if;
      if exists (select 1 from unnest(indices) i
                 where i >= jsonb_array_length(q.exercice -> case q.type when 'trous' then 'etiquettes'
                                                                         when 'relier' then 'droite'
                                                                         when 'erreur' then 'passages'
                                                                         else 'cases' end)) then
        raise exception 'Réponse invalide. Place les éléments puis valide.' using errcode = '22023';
      end if;
      -- Une étiquette ou une définition ne sert qu'une fois ; une case reçoit autant de cartes qu'on veut
      if q.type <> 'classer' and (select count(distinct i) from unnest(indices) i) <> cardinality(indices) then
        raise exception 'Utilise chaque élément une seule fois.' using errcode = '22023';
      end if;
      valeur := p_valeur;
    when 'nuage' then
      texte := lower(regexp_replace(trim(coalesce(p_valeur #>> '{}', '')), '\s+', ' ', 'g'));
      if char_length(texte) < 1 or char_length(texte) > 30 then
        raise exception 'Écris un mot ou une courte expression (30 caractères maximum).' using errcode = '22023';
      end if;
      valeur := to_jsonb(texte);
    when 'ouverte' then
      texte := trim(coalesce(p_valeur #>> '{}', ''));
      if char_length(texte) < 1 or char_length(texte) > 280 then
        raise exception 'Ta réponse doit faire entre 1 et 280 caractères.' using errcode = '22023';
      end if;
      valeur := to_jsonb(texte);
  end case;

  -- Question ouverte : jusqu'à max_reponses réponses, une par une (rang 1, 2, 3…)
  if q.type = 'ouverte' then
    select count(*) into nb_deja from public.reponses
     where question_id = q.id and participant_id = moi.id;
    if nb_deja >= q.max_reponses then
      if q.max_reponses = 1 then
        raise exception 'Tu as déjà répondu à cette question.' using errcode = '23505';
      end if;
      raise exception 'Tu as déjà envoyé tes % réponses.', q.max_reponses using errcode = '23505';
    end if;
    v_rang := nb_deja + 1;
  end if;

  v_temps_ms := greatest(0, (extract(epoch from (now() - case when v_tour = 2 then q.phase_le else q.ouverte_le end)) * 1000)::int);

  -- Mode compétition : les points sont calculés à la FERMETURE de la question (calculer_points_question),
  -- comme est_correcte : rien ne doit trahir la bonne réponse avant.

  -- Deuxième vote : il remplace le premier (déjà gardé dans premier_vote), une seule fois
  if v_tour = 2 then
    v_nouvelle := valeur;
    update public.reponses r
       set valeur = v_nouvelle, certitude = v_certitude, temps_ms = v_temps_ms, tour = 2
     where r.question_id = q.id and r.participant_id = moi.id and r.tour = 1;
    if found then
      return jsonb_build_object('enregistree', true, 'rang', 1, 'max_reponses', q.max_reponses);
    end if;
  end if;

  begin
    insert into public.reponses (session_id, question_id, participant_id, valeur, temps_ms, rang, certitude, tour)
    values (s.id, q.id, moi.id, valeur, v_temps_ms, v_rang, v_certitude, v_tour);
  exception when unique_violation then
    if q.type = 'ouverte' and q.max_reponses > 1 then
      raise exception 'Ta réponse n''a pas pu être enregistrée. Réessaie dans un instant.' using errcode = '23505';
    end if;
    raise exception 'Tu as déjà répondu à cette question.' using errcode = '23505';
  end;

  return jsonb_build_object('enregistree', true, 'rang', v_rang, 'max_reponses', q.max_reponses);
end $$;

-- -----------------------------------------------------------------------------
-- Résultats : corrections et passages marqués ; avant / après pour un QCM revoté
-- -----------------------------------------------------------------------------
create or replace function public.comparer_votes(p_question uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'repartition_avant', (select jsonb_agg((select count(*)::int from public.reponses r
                                            where r.question_id = q.id and r.premier_vote = i.idx) order by i.idx)
                          from generate_series(0, array_length(q.choix, 1) - 1) as i(idx)),
    'nb_avant',          count(r.premier_vote),
    'taux_avant',        round(100.0 * count(*) filter (where r.premier_vote = q.bonne_reponse) / nullif(count(r.premier_vote), 0)),
    'nb_passes_juste',   count(*) filter (where r.premier_vote <> q.bonne_reponse and (r.valeur #>> '{}')::int = q.bonne_reponse),
    'nb_certains_avant', count(*) filter (where r.premiere_certitude = 3),
    'nb_certains_apres', count(*) filter (where r.certitude = 3))
  from public.questions_session q
  left join public.reponses r on r.question_id = q.id
  where q.id = p_question
  group by q.id;
$$;

create or replace function public.resultats_question(p_question uuid, p_vue text default 'auto')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  q          public.questions_session;
  formateur  boolean;
  moi        public.participants;
  ma         public.reponses;
  detail     jsonb;
begin
  select * into q from public.questions_session where id = p_question;
  if not found then return null; end if;

  formateur := public.anime_session(q.session_id) and coalesce(p_vue, 'auto') <> 'participant';
  if not formateur and not public.participe_a(q.session_id) then
    raise exception 'Tu ne participes pas à ce quiz.' using errcode = '42501';
  end if;
  if q.fermee_le is null then
    raise exception 'Les résultats seront visibles à la fin de la question.' using errcode = '55000';
  end if;

  if q.type = 'qcm' then
    detail := jsonb_build_object(
      'bonne_reponse', q.bonne_reponse,
      'repartition', (select jsonb_agg(coalesce(c.n, 0) order by i.idx)
                      from generate_series(0, array_length(q.choix, 1) - 1) as i(idx)
                      left join (select (valeur #>> '{}')::int as idx, count(*)::int n
                                 from public.reponses where question_id = q.id group by 1) c
                        on c.idx = i.idx),
      'taux_reussite', (select round(100.0 * count(*) filter (where est_correcte) / nullif(count(*), 0))
                        from public.reponses where question_id = q.id)
    );
    if q.phase = 'vote2' then
      detail := detail || jsonb_build_object('revote', public.comparer_votes(q.id));
    end if;
  elsif q.type = 'qcm_multiple' then
    detail := jsonb_build_object(
      'bonnes_reponses', to_jsonb(public.indices_tries(q.bonnes_reponses)),
      -- nombre de personnes ayant coché chaque proposition
      'repartition', (select jsonb_agg(coalesce(c.n, 0) order by i.idx)
                      from generate_series(0, array_length(q.choix, 1) - 1) as i(idx)
                      left join (select e::int as idx, count(*)::int n
                                 from public.reponses r, jsonb_array_elements_text(r.valeur) e
                                 where r.question_id = q.id group by 1) c
                        on c.idx = i.idx),
      'taux_reussite', (select round(100.0 * count(*) filter (where est_correcte) / nullif(count(*), 0))
                        from public.reponses where question_id = q.id)
    );
  elsif q.type = 'sondage' then
    -- Sondage : la répartition seulement (pas de bonne réponse, pas de taux de réussite)
    detail := jsonb_build_object(
      'repartition', (select jsonb_agg(coalesce(c.n, 0) order by i.idx)
                      from generate_series(0, array_length(q.choix, 1) - 1) as i(idx)
                      left join (select (valeur #>> '{}')::int as idx, count(*)::int n
                                 from public.reponses where question_id = q.id group by 1) c
                        on c.idx = i.idx)
    );
  elsif q.type = 'sondage_multiple' then
    -- Sondage à plusieurs réponses : nombre de personnes ayant coché chaque proposition
    detail := jsonb_build_object(
      'repartition', (select jsonb_agg(coalesce(c.n, 0) order by i.idx)
                      from generate_series(0, array_length(q.choix, 1) - 1) as i(idx)
                      left join (select e::int as idx, count(*)::int n
                                 from public.reponses r, jsonb_array_elements_text(r.valeur) e
                                 where r.question_id = q.id group by 1) c
                        on c.idx = i.idx)
    );
  elsif q.type = 'echelle' then
    detail := jsonb_build_object(
      'repartition', (select jsonb_agg(coalesce(c.n, 0) order by v.val)
                      from generate_series(1, 5) as v(val)
                      left join (select (valeur #>> '{}')::int as val, count(*)::int n
                                 from public.reponses where question_id = q.id group by 1) c
                        on c.val = v.val),
      'moyenne', (select round(avg((valeur #>> '{}')::numeric), 1)
                  from public.reponses where question_id = q.id)
    );
  elsif q.type = 'nuage' then
    detail := jsonb_build_object(
      'mots', coalesce((select jsonb_agg(jsonb_build_object('mot', mot, 'nombre', n) order by n desc, mot)
                        from (select valeur #>> '{}' as mot, count(*)::int n
                              from public.reponses where question_id = q.id and not masquee
                              group by 1 order by 2 desc, 1 limit 60) m), '[]'::jsonb)
    );
  elsif public.est_exercice(q.type) then
    detail := jsonb_build_object(
      'solution', q.solution,
      -- part des personnes ayant juste, pour chaque trou, élément ou carte (null si personne n'a répondu)
      'reussite', (select jsonb_agg(c.part order by c.idx)
                   from (select i.idx, (select round(100.0 * count(*) filter (where (public.elements_justes(q.type, q.exercice, q.solution, r.valeur))[i.idx])
                                                    / nullif(count(*), 0))
                                        from public.reponses r where r.question_id = q.id) as part
                         from generate_series(1, jsonb_array_length(q.solution)) as i(idx)) c),
      'nb_parfaits', (select count(*) from public.reponses where question_id = q.id and est_correcte),
      'taux_reussite', (select round(100.0 * avg(score)) from public.reponses where question_id = q.id)
    );
    if q.type = 'erreur' then
      detail := detail || jsonb_build_object(
        'corrections', q.corrections,
        -- part des personnes ayant marqué chaque passage, juste ou faux
        'marques', (select jsonb_agg((select round(100.0 * count(*) filter (where r.valeur @> to_jsonb(i.idx)) / nullif(count(*), 0))
                                      from public.reponses r where r.question_id = q.id) order by i.idx)
                    from generate_series(0, jsonb_array_length(q.exercice -> 'passages') - 1) as i(idx)));
    end if;
  else -- ouverte : toutes les réponses, textes sans pseudo (anonymat à l'écran)
    detail := jsonb_build_object(
      'reponses', coalesce((select jsonb_agg(jsonb_build_object(
                              'id', r.id,
                              'texte', r.valeur #>> '{}',
                              'coup_de_coeur', exists (select 1 from public.mentions m
                                                       where m.reponse_id = r.id and m.type = 'coup_de_coeur'))
                            order by r.cree_le, r.rang)
                            from public.reponses r where r.question_id = q.id and not r.masquee), '[]'::jsonb)
    );
  end if;

  detail := detail || jsonb_build_object(
    'question_id', q.id,
    'explication', q.explication,
    'max_reponses', q.max_reponses,
    -- nombre TOTAL de réponses (plusieurs par personne possibles pour une question ouverte)
    'nb_reponses', (select count(*) from public.reponses where question_id = q.id),
    'nb_participants_ayant_repondu', (select count(distinct participant_id) from public.reponses where question_id = q.id)
  );

  if not formateur then
    select * into moi from public.participants where session_id = q.session_id and utilisateur_id = auth.uid();
    select * into ma from public.reponses where question_id = q.id and participant_id = moi.id
     order by rang limit 1;
    detail := detail || jsonb_build_object(
      'ma_reponse',   case when ma.id is null then null else ma.valeur end,
      'mes_reponses', coalesce((select jsonb_agg(r.valeur order by r.rang)
                                from public.reponses r
                                where r.question_id = q.id and r.participant_id = moi.id), '[]'::jsonb),
      'est_correcte', ma.est_correcte,
      'ma_contribution', case when ma.id is null then 0
                              else trim_scale(1 + round(coalesce(ma.score, case when ma.est_correcte then 1 else 0 end), 1)) end
    );
    if q.phase = 'vote2' then
      detail := detail || jsonb_build_object('mon_premier_vote', ma.premier_vote);
    end if;
    if public.est_exercice(q.type) then
      detail := detail || jsonb_build_object(
        'mon_detail', case when ma.id is null then null
                           else to_jsonb(public.elements_justes(q.type, q.exercice, q.solution, ma.valeur)) end,
        'presque', coalesce(ma.score > 0 and ma.score < 1, false));
    end if;
    if q.type = 'qcm_multiple' then
      -- « Presque » : pas exacte, mais rien que de bonnes réponses cochées (au moins une)
      detail := detail || jsonb_build_object(
        'presque', ma.id is not null
                   and not coalesce(ma.est_correcte, false)
                   and public.indices_tries(ma.valeur) <@ public.indices_tries(q.bonnes_reponses));
    end if;
  end if;
  return detail;
end $$;

-- -----------------------------------------------------------------------------
-- État de la session : phase, nombre de votes du tour en cours, premier vote (formateur seul)
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- Mentions, bilan, export, rapport : mêmes calculs, avec la chasse à l'erreur
-- -----------------------------------------------------------------------------
create or replace function public.calculer_mentions(p_session uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  nb_posees int;
begin
  select count(*) into nb_posees from public.questions_session
  where session_id = p_session and ouverte_le is not null and type <> 'atelier';

  -- « A répondu à tout » : questions DISTINCTES (plusieurs réponses à une ouverte = une)
  if nb_posees > 0 then
    insert into public.mentions (session_id, participant_id, type)
    select p_session, r.participant_id, 'a_repondu_a_tout'
    from public.reponses r where r.session_id = p_session
    group by r.participant_id having count(distinct r.question_id) = nb_posees
    on conflict do nothing;
  end if;

  with qcm as (
    select id, ntile(2) over (order by ordre) moitie
    from public.questions_session
    where session_id = p_session and public.a_bonne_reponse(type) and fermee_le is not null
  ),
  taux as (
    select r.participant_id,
           avg(coalesce(r.score, case when r.est_correcte then 1.0 else 0 end)) filter (where qcm.moitie = 1) t1,
           avg(coalesce(r.score, case when r.est_correcte then 1.0 else 0 end)) filter (where qcm.moitie = 2) t2
    from public.reponses r join qcm on qcm.id = r.question_id
    group by r.participant_id
  ),
  progres as (
    select participant_id, t2 - t1 delta from taux where t1 is not null and t2 is not null
  )
  insert into public.mentions (session_id, participant_id, type)
  select p_session, participant_id, 'plus_belle_progression'
  from progres
  where (select count(*) from qcm) >= 4
    and delta > 0
    and delta = (select max(delta) from progres)
  on conflict do nothing;
end $$;

CREATE OR REPLACE FUNCTION public.bilan_session(p_session uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'jauge',           public.jauge_session(p_session),
    'nb_participants', (select count(*) from public.participants where session_id = p_session),
    'nb_reponses',     (select count(*) from public.reponses where session_id = p_session),
    'taux_reussite_qcm', (select round(100.0 * avg(coalesce(r.score, case when r.est_correcte then 1.0 else 0 end)))
                          from public.reponses r
                          join public.questions_session q on q.id = r.question_id
                          where r.session_id = p_session and public.a_bonne_reponse(q.type)),
    'nuage', coalesce((select jsonb_agg(jsonb_build_object('mot', mot, 'nombre', n) order by n desc, mot)
                       from (select r.valeur #>> '{}' mot, count(*)::int n
                             from public.reponses r
                             join public.questions_session q on q.id = r.question_id
                             where r.session_id = p_session and q.type = 'nuage' and not r.masquee
                             group by 1 order by 2 desc, 1 limit 60) m), '[]'::jsonb),
    'mentions', coalesce((select jsonb_agg(jsonb_build_object(
                            'type', m.type,
                            'pseudo', p.pseudo,
                            'texte', case when m.type = 'coup_de_coeur' then r.valeur #>> '{}' end)
                          order by m.type, p.pseudo)
                          from public.mentions m
                          join public.participants p on p.id = m.participant_id
                          left join public.reponses r on r.id = m.reponse_id
                          where m.session_id = p_session), '[]'::jsonb)
  )
  -- Mode compétition : les premières places (jamais la liste complète)
  || case when (select mode_competition from public.sessions where id = p_session)
          then jsonb_build_object('podium', public.classement_premiers(p_session))
          else '{}'::jsonb end;
$function$;

drop function public.export_session(uuid);
create or replace function public.export_session(p_session uuid)
returns table (
  question_ordre int, question_type public.type_question, question text,
  pseudo text, table_nom text, reponse text, est_correcte boolean, temps_secondes numeric,
  repondu_le timestamptz, points integer, score numeric,
  premier_vote text, certitude text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.verifier_animateur(p_session);
  return query
    select q.ordre, q.type, case when btrim(q.enonce) = '' then '[photo]' else q.enonce end, p.pseudo, t.nom,
           case when q.type in ('qcm', 'sondage') then q.choix[(r.valeur #>> '{}')::int + 1]
                when q.type in ('qcm_multiple', 'sondage_multiple')
                  then (select string_agg(q.choix[i + 1], ' ; ' order by i)
                        from unnest(public.indices_tries(r.valeur)) as u(i))
                when public.est_exercice(q.type) then public.texte_exercice(q.type, q.exercice, r.valeur)
                else r.valeur #>> '{}' end,
           r.est_correcte, round(r.temps_ms / 1000.0, 1), r.cree_le, r.points, r.score,
           q.choix[r.premier_vote + 1], (array['Je devine', 'Je pense que oui', 'Aucun doute'])[r.certitude]
    from public.reponses r
    join public.questions_session q on q.id = r.question_id
    join public.participants p on p.id = r.participant_id
    left join public.tables_salle t on t.id = p.table_id
    where r.session_id = p_session
    order by q.ordre, p.pseudo, r.rang;
end $$;

create or replace function public.rapport_par_jeton(p_jeton uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d       public.demandes_rapport;
  s       public.sessions;
  moi     public.participants;
  regles  jsonb;
  qs      jsonb;
  nom     text;
begin
  select * into d from public.demandes_rapport where jeton_rapport = p_jeton;
  if not found then
    raise exception 'Ce rapport n''existe plus. Les rapports sont conservés 90 jours.' using errcode = 'P0002';
  end if;
  select * into s from public.sessions where id = d.session_id;
  select * into moi from public.participants where id = d.participant_id;
  select f.nom into nom from public.formateurs f where f.id = s.formateur_id;
  regles := public.rapport_regles(s.id);

  select coalesce(jsonb_agg(jsonb_build_object(
      'ordre',          q.ordre,
      'type',           q.type,
      'enonce',         q.enonce,
      'image_url',      to_jsonb(q.image_question),      -- chemin dans le stockage « quiz-images »
      'choix',          to_jsonb(q.choix),
      'images_choix',   to_jsonb(q.images_choix),
      'exercice',       q.exercice,
      'mes_reponses',   case
                          when public.est_exercice(q.type) then
                            coalesce((select r.valeur from public.reponses r
                                      where r.question_id = q.id and r.participant_id = moi.id), '[]'::jsonb)
                          when q.type in ('qcm_multiple', 'sondage_multiple') then
                            coalesce((select to_jsonb(public.indices_tries(r.valeur))
                                      from public.reponses r
                                      where r.question_id = q.id and r.participant_id = moi.id
                                      order by r.rang limit 1), '[]'::jsonb)
                          else
                            coalesce((select jsonb_agg(r.valeur order by r.rang)
                                      from public.reponses r
                                      where r.question_id = q.id and r.participant_id = moi.id), '[]'::jsonb)
                        end,
      'bonnes_reponses', case
                           when q.fermee_le is null and s.etat not in ('bilan', 'terminee') then null
                           when q.type = 'qcm' then jsonb_build_array(q.bonne_reponse)
                           when q.type = 'qcm_multiple' then to_jsonb(public.indices_tries(q.bonnes_reponses))
                           when public.est_exercice(q.type) then q.solution
                         end,
      'corrections',    case when q.fermee_le is not null or s.etat in ('bilan', 'terminee') then q.corrections end,
      'mon_premier_vote', (select r.premier_vote from public.reponses r
                           where r.question_id = q.id and r.participant_id = moi.id and q.phase = 'vote2'),
      'explication',    case when q.fermee_le is not null or s.etat in ('bilan', 'terminee')
                             then to_jsonb(q.explication) end,
      'etapes',         case when q.type = 'atelier' then
                          coalesce((select jsonb_agg(jsonb_build_object('titre', e.titre, 'mon_rendu', to_jsonb(ra.texte))
                                                     order by e.ordre)
                                    from public.etapes_session e
                                    left join public.rendus_atelier ra
                                           on ra.etape_id = e.id and ra.participant_id = moi.id
                                    where e.question_id = q.id), '[]'::jsonb)
                        end
    ) order by q.ordre), '[]'::jsonb)
  into qs
  from public.questions_session q
  where q.session_id = s.id and q.ouverte_le is not null;

  return jsonb_build_object(
    'quiz_titre',          s.titre,
    'date',                s.cree_le,
    'formateur_nom',       to_jsonb(nom),
    'pseudo',              moi.pseudo,
    'questions',           qs,
    'liens_suivi',         regles->'liens_suivi',
    'newsletter_proposee', (regles->>'newsletter_proposee')::boolean,
    'jeton_newsletter',    case when (regles->>'newsletter_proposee')::boolean
                                 and d.newsletter_confirmee_le is null
                                then to_jsonb(d.jeton_newsletter) end,
    'newsletter_confirmee', d.newsletter_confirmee_le is not null,
    'url_confidentialite', regles->'url_confidentialite');
end $$;

create or replace function public.rapport_pour_envoi(p_demande uuid, p_utilisateur uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d       public.demandes_rapport;
  s       public.sessions;
  moi     public.participants;
  regles  jsonb;
  nom     text;
begin
  select dr.* into d
  from public.demandes_rapport dr
  join public.participants p on p.id = dr.participant_id
  where dr.id = p_demande and p.utilisateur_id = p_utilisateur;
  if not found then
    raise exception 'Cette demande de rapport est introuvable.' using errcode = 'P0002';
  end if;
  if not d.a_envoyer then
    raise exception 'Ce rapport a déjà été envoyé.' using errcode = '55000';
  end if;
  select * into s from public.sessions where id = d.session_id;
  select * into moi from public.participants where id = d.participant_id;
  select f.nom into nom from public.formateurs f where f.id = s.formateur_id;
  regles := public.rapport_regles(s.id);

  return jsonb_build_object(
    'email',               d.email,
    'jeton_rapport',       d.jeton_rapport,
    'quiz_titre',          s.titre,
    'date',                s.cree_le,
    'formateur_nom',       to_jsonb(nom),
    'pseudo',              moi.pseudo,
    'nb_questions',        (select count(*) from public.questions_session
                            where session_id = s.id and ouverte_le is not null),
    'nb_bonnes',           (select count(*) from public.reponses r
                            join public.questions_session q on q.id = r.question_id
                            where r.participant_id = moi.id and public.a_bonne_reponse(q.type)
                              and r.est_correcte),
    'liens_suivi',         regles->'liens_suivi',
    'newsletter_proposee', (regles->>'newsletter_proposee')::boolean,
    'jeton_newsletter',    case when (regles->>'newsletter_proposee')::boolean
                                 and d.newsletter_confirmee_le is null
                                then to_jsonb(d.jeton_newsletter) end,
    'url_confidentialite', regles->'url_confidentialite');
end $$;

-- -----------------------------------------------------------------------------
-- Droits d'exécution
-- -----------------------------------------------------------------------------
revoke execute on function
  public.est_exercice(public.type_question), public.a_bonne_reponse(public.type_question),
  public.terminer_question(uuid), public.relancer_vote(uuid), public.comparer_votes(uuid),
  public.export_session(uuid)
from public, anon, authenticated;
grant execute on function public.export_session(uuid), public.relancer_vote(uuid) to authenticated;
-- Appelée par la contrainte de la table questions au moment où le formateur enregistre son quiz
grant execute on function public.est_exercice(public.type_question) to authenticated;
