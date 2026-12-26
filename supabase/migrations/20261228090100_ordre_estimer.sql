-- =============================================================================
-- Troisième livraison des exercices (voir docs/SPEC-EXERCICES.md) :
--   A. remettre dans l'ordre (type `ordre`) ;
--   B. estimer un nombre (type `estimer`).
-- =============================================================================
-- A. `questions.exercice` = { "etapes": ["…", "…"] }, dans le BON ordre.
--    La salle reçoit { "etapes": [mélangées] } ; `solution[i]` = numéro (dans la liste mélangée)
--    de l'étape qui va en position i. La réponse a la même forme et contient toutes les étapes.
-- B. `questions.exercice` = { "valeur": 50, "min": 0, "max": 100, "unite": "entreprises", "marge": 5 }
--    (nombres entiers). La salle reçoit { "min", "max", "unite", "marge", "pas" } ; `solution` = [50].
--    La réponse est [nombre]. À moins de `marge` : juste. Au-delà, la note descend avec la
--    distance, jusqu'à 0 à une demi-échelle de la réponse.
-- Aucune table ne change : seulement les règles.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Familles de types et contenu valide
-- -----------------------------------------------------------------------------
create or replace function public.est_exercice(p_type public.type_question)
returns boolean language sql immutable set search_path = '' as $$
  select p_type in ('trous', 'relier', 'classer', 'erreur', 'ordre', 'estimer');
$$;

-- Pas du curseur : 1 jusqu'à 200 graduations, sinon le premier nombre rond (2, 5, 10, 20, 50…) qui en laisse 200 au plus
create or replace function public.pas_estimation(p_min bigint, p_max bigint)
returns bigint language sql immutable set search_path = '' as $$
  select min(c.pas)::bigint
  from (select m.mult * power(10::numeric, e.exposant) as pas
        from unnest(array[1, 2, 5]) as m(mult), generate_series(0, 8) as e(exposant)) c
  where (p_max - p_min) <= 200 * c.pas;
$$;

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
  etapes   text[];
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

  elsif p_type = 'ordre' then
    if jsonb_typeof(p -> 'etapes') is distinct from 'array'
       or exists (select 1 from jsonb_array_elements(p -> 'etapes') e where jsonb_typeof(e) <> 'string') then return false; end if;
    select coalesce(array_agg(lower(btrim(e))), '{}') into etapes from jsonb_array_elements_text(p -> 'etapes') e;
    n := cardinality(etapes);
    return n between 3 and 6
       and not exists (select 1 from unnest(etapes) t where char_length(t) not between 1 and 80)
       and (select count(distinct t) from unnest(etapes) t) = n;

  elsif p_type = 'estimer' then
    if jsonb_typeof(p -> 'unite') is distinct from 'string'
       or char_length(btrim(p ->> 'unite')) > 30
       or exists (select 1 from unnest(array['valeur', 'min', 'max', 'marge']) c
                  where jsonb_typeof(p -> c) is distinct from 'number' or (p ->> c) !~ '^-?[0-9]{1,10}$') then return false; end if;
    return (p ->> 'min')::bigint >= -1000000000
       and (p ->> 'max')::bigint <= 1000000000
       and (p ->> 'max')::bigint - (p ->> 'min')::bigint >= 5
       and (p ->> 'valeur')::bigint between (p ->> 'min')::bigint and (p ->> 'max')::bigint
       -- une marge plus large que le quart de l'échelle donnerait raison à presque tout le monde
       and (p ->> 'marge')::bigint >= 0
       and (p ->> 'marge')::bigint * 4 <= (p ->> 'max')::bigint - (p ->> 'min')::bigint;
  end if;
  return false;
end $$;

-- -----------------------------------------------------------------------------
-- Préparation au lancement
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

  -- Estimation : rien à mélanger. La marge couvre au moins l'écart entre deux crans du curseur.
  if p_type = 'estimer' then
    return jsonb_build_object(
      'contenu', jsonb_build_object(
        'min', p -> 'min', 'max', p -> 'max', 'unite', btrim(p ->> 'unite'),
        'pas', public.pas_estimation((p ->> 'min')::bigint, (p ->> 'max')::bigint),
        'marge', greatest((p ->> 'marge')::bigint, public.pas_estimation((p ->> 'min')::bigint, (p ->> 'max')::bigint) / 2)),
      'solution', jsonb_build_array(p -> 'valeur'));
  end if;

  if p_type = 'trous' then
    select array_agg(btrim(m[1])) into bons from regexp_matches(p ->> 'texte', '\[([^][]+)\]', 'g') m;
    select bons || coalesce(array_agg(btrim(e)), '{}') into elements from jsonb_array_elements_text(p -> 'intrus') e;
  elsif p_type = 'relier' then
    select array_agg(btrim(e ->> 'droite') order by o) into elements
      from jsonb_array_elements(p -> 'paires') with ordinality t(e, o);
  elsif p_type = 'ordre' then
    select array_agg(btrim(e) order by o) into elements
      from jsonb_array_elements_text(p -> 'etapes') with ordinality t(e, o);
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

  -- Trous, relier et ordre : pour chaque trou, élément de gauche ou position, où se trouve le bon élément mélangé ?
  select jsonb_agg(o.rang - 1 order by o.i) into solution
    from unnest(ordre) with ordinality o(i, rang)
   where p_type in ('relier', 'ordre') or o.i <= cardinality(bons);
  if p_type = 'trous' then
    return jsonb_build_object(
      'contenu', jsonb_build_object(
        'segments',   to_jsonb(regexp_split_to_array(p ->> 'texte', '\[[^][]+\]')),
        'etiquettes', (select jsonb_agg(elements[o.i] order by o.rang) from unnest(ordre) with ordinality o(i, rang))),
      'solution', solution);
  end if;
  if p_type = 'ordre' then
    return jsonb_build_object(
      'contenu', jsonb_build_object(
        'etapes', (select jsonb_agg(elements[o.i] order by o.rang) from unnest(ordre) with ordinality o(i, rang))),
      'solution', solution);
  end if;
  return jsonb_build_object(
    'contenu', jsonb_build_object(
      'gauche', (select jsonb_agg(btrim(e ->> 'gauche') order by o) from jsonb_array_elements(p -> 'paires') with ordinality t(e, o)),
      'droite', (select jsonb_agg(elements[o.i] order by o.rang) from unnest(ordre) with ordinality o(i, rang))),
    'solution', solution);
end $$;

-- -----------------------------------------------------------------------------
-- Correction. Ordre : une étape est juste quand elle est à sa place.
-- Estimation : juste à moins de la marge ; la note partielle suit la distance.
-- -----------------------------------------------------------------------------
create or replace function public.elements_justes(p_type public.type_question, p_exercice jsonb, p_solution jsonb, p_valeur jsonb)
returns boolean[] language sql immutable set search_path = '' as $$
  select array_agg(coalesce(
           case when p_type = 'erreur' then p_valeur @> bon
                when p_type = 'trous'
                then lower(p_exercice -> 'etiquettes' ->> (p_valeur ->> (o::int - 1))::int)
                   = lower(p_exercice -> 'etiquettes' ->> (bon #>> '{}')::int)
                when p_type = 'estimer'
                then abs((p_valeur ->> 0)::bigint - (bon #>> '{}')::bigint) <= (p_exercice ->> 'marge')::bigint
                else (p_valeur ->> (o::int - 1))::int = (bon #>> '{}')::int end, false) order by o)
  from jsonb_array_elements(p_solution) with ordinality t(bon, o);
$$;

create or replace function public.score_exercice(p_type public.type_question, p_exercice jsonb, p_solution jsonb, p_valeur jsonb)
returns numeric language sql immutable set search_path = '' as $$
  select case
    when p_type = 'estimer' and not (public.elements_justes(p_type, p_exercice, p_solution, p_valeur))[1] then
      -- jamais 1 par arrondi : 1 veut dire « juste »
      least(0.9999, greatest(0, round(1 - (abs((p_valeur ->> 0)::bigint - (p_solution ->> 0)::bigint) - (p_exercice ->> 'marge')::bigint)
                                          / (((p_exercice ->> 'max')::bigint - (p_exercice ->> 'min')::bigint) / 2.0), 4)))
    else (select round(count(*) filter (where juste)::numeric / count(*), 4)
          from unnest(public.elements_justes(p_type, p_exercice, p_solution, p_valeur)) juste) end;
$$;

create or replace function public.texte_exercice(p_type public.type_question, p_exercice jsonb, p_valeur jsonb)
returns text language sql immutable set search_path = '' as $$
  select string_agg(
           case p_type
             when 'trous'  then coalesce(p_exercice -> 'etiquettes' ->> (v #>> '{}')::int, '…')
             when 'erreur' then coalesce(p_exercice -> 'passages' ->> (v #>> '{}')::int, '…')
             when 'relier' then (p_exercice -> 'gauche' ->> (o::int - 1)) || ' = ' || coalesce(p_exercice -> 'droite' ->> (v #>> '{}')::int, '…')
             when 'ordre'  then o || '. ' || coalesce(p_exercice -> 'etapes' ->> (v #>> '{}')::int, '…')
             when 'estimer' then btrim((v #>> '{}') || ' ' || (p_exercice ->> 'unite'))
             else (p_exercice -> 'cartes' ->> (o::int - 1)) || ' = ' || coalesce(p_exercice -> 'cases' ->> (v #>> '{}')::int, '…') end,
           ' ; ' order by o)
  from jsonb_array_elements(p_valeur) with ordinality t(v, o);
$$;

-- -----------------------------------------------------------------------------
-- Réponse d'une personne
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
    when 'trous', 'relier', 'classer', 'erreur', 'ordre' then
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
                                                                         when 'ordre' then 'etapes'
                                                                         else 'cases' end)) then
        raise exception 'Réponse invalide. Place les éléments puis valide.' using errcode = '22023';
      end if;
      -- Une étiquette ou une définition ne sert qu'une fois ; une case reçoit autant de cartes qu'on veut
      if q.type <> 'classer' and (select count(distinct i) from unnest(indices) i) <> cardinality(indices) then
        raise exception 'Utilise chaque élément une seule fois.' using errcode = '22023';
      end if;
      -- Un ordre se donne en entier : une liste à moitié rangée ne veut rien dire
      if q.type = 'ordre' and cardinality(indices) <> nb_choix then
        raise exception 'Réponse invalide. Range toutes les étapes puis valide.' using errcode = '22023';
      end if;
      valeur := p_valeur;
    when 'estimer' then
      if jsonb_typeof(p_valeur) is distinct from 'array' then
        raise exception 'Réponse invalide. Choisis un nombre puis valide.' using errcode = '22023';
      end if;
      if jsonb_array_length(p_valeur) <> 1
         or jsonb_typeof(p_valeur -> 0) <> 'number' or (p_valeur ->> 0) !~ '^-?[0-9]{1,10}$' then
        raise exception 'Réponse invalide. Choisis un nombre puis valide.' using errcode = '22023';
      end if;
      if (p_valeur ->> 0)::bigint not between (q.exercice ->> 'min')::bigint and (q.exercice ->> 'max')::bigint then
        raise exception 'Choisis un nombre entre % et %.', q.exercice ->> 'min', q.exercice ->> 'max' using errcode = '22023';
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
-- Résultats : toutes les estimations, sans nom, et celle du milieu de la salle
-- -----------------------------------------------------------------------------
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
    if q.type = 'estimer' then
      detail := detail || (
        select jsonb_build_object(
          -- triées : l'ordre d'arrivée des réponses ne sort pas
          'estimations', coalesce(jsonb_agg((r.valeur ->> 0)::bigint order by (r.valeur ->> 0)::bigint), '[]'::jsonb),
          'mediane', percentile_disc(0.5) within group (order by (r.valeur ->> 0)::bigint))
        from public.reponses r where r.question_id = q.id);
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
-- Droits d'exécution
-- -----------------------------------------------------------------------------
revoke execute on function public.pas_estimation(bigint, bigint) from public, anon, authenticated;
