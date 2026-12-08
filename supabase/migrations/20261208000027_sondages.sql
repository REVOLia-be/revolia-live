-- =============================================================================
-- Sondages (types `sondage` et `sondage_multiple`) : des propositions comme un
-- QCM, mais AUCUNE bonne réponse.
-- =============================================================================
-- * Une réponse : un indice (sondage) ou un tableau d'indices distincts, trié
--   (sondage_multiple : au moins une proposition, sans nombre imposé).
-- * Pas de bonne réponse : est_correcte reste NULL, aucun taux de réussite,
--   pas de célébration automatique, rien dans les mentions ni le parcours QCM.
-- * Jauge : 1 point par personne qui répond (comme une échelle ou un nuage).
-- * Mode compétition : 100 points de participation (comme une échelle).
-- * Résultats : la répartition des réponses, une fois la question fermée.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Cohérence des questions : un sondage a 2 à 6 propositions et aucune bonne réponse
-- -----------------------------------------------------------------------------
alter table public.questions drop constraint qcm_coherent;
alter table public.questions add constraint qcm_coherent check (
  (type = 'qcm'
     and choix is not null
     and array_length(choix, 1) between 2 and 6
     and bonne_reponse is not null
     and bonne_reponse >= 0 and bonne_reponse < array_length(choix, 1))
  or (type = 'qcm_multiple'
     and choix is not null
     and array_length(choix, 1) between 2 and 6
     and bonne_reponse is null
     and public.bonnes_reponses_valides(bonnes_reponses, array_length(choix, 1)))
  or (type in ('sondage', 'sondage_multiple')
     and choix is not null
     and array_length(choix, 1) between 2 and 6
     and bonne_reponse is null and bonnes_reponses is null)
  or (type = 'atelier'
     and choix is null and bonne_reponse is null and bonnes_reponses is null
     and image_question is null
     and char_length(btrim(enonce)) >= 1)
  or (type not in ('qcm', 'qcm_multiple', 'sondage', 'sondage_multiple', 'atelier')
     and choix is null and bonne_reponse is null and bonnes_reponses is null)
);

-- Propositions en photos : possibles aussi pour un sondage
alter table public.questions drop constraint questions_images_choix_valides;
alter table public.questions add constraint questions_images_choix_valides check (
  images_choix is null
  or (type in ('qcm', 'qcm_multiple', 'sondage', 'sondage_multiple')
      and public.images_choix_valides(images_choix, cardinality(choix)))
);

-- -----------------------------------------------------------------------------
-- repondre : accepte un indice (sondage) ou une liste d'indices (sondage_multiple)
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

  -- Validation selon le type
  case q.type
    when 'qcm', 'sondage', 'echelle' then
      begin
        nombre := (p_valeur #>> '{}')::int;
      exception when others then
        raise exception 'Réponse invalide. Touche une des propositions.' using errcode = '22023';
      end;
      if (q.type in ('qcm', 'sondage') and (nombre < 0 or nombre >= array_length(q.choix, 1)))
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

  v_temps_ms := greatest(0, (extract(epoch from (now() - q.ouverte_le)) * 1000)::int);

  -- Mode compétition : les points sont calculés à la FERMETURE de la question (calculer_points_question),
  -- comme est_correcte : rien ne doit trahir la bonne réponse avant.

  begin
    insert into public.reponses (session_id, question_id, participant_id, valeur, temps_ms, rang)
    values (s.id, q.id, moi.id, valeur, v_temps_ms, v_rang);
  exception when unique_violation then
    if q.type = 'ouverte' and q.max_reponses > 1 then
      raise exception 'Ta réponse n''a pas pu être enregistrée. Réessaie dans un instant.' using errcode = '23505';
    end if;
    raise exception 'Tu as déjà répondu à cette question.' using errcode = '23505';
  end;

  return jsonb_build_object('enregistree', true, 'rang', v_rang, 'max_reponses', q.max_reponses);
end $$;

-- -----------------------------------------------------------------------------
-- resultats_question : la répartition seulement pour un sondage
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
                              else 1 + case when ma.est_correcte then 1 else 0 end end
    );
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
-- calculer_points_question (mode compétition) : un sondage rapporte 100 points de participation
-- -----------------------------------------------------------------------------
create or replace function public.calculer_points_question(p_question uuid)
returns void language sql volatile security definer set search_path = '' as $$
  update public.reponses r
     set points = case
           when q.type in ('qcm', 'qcm_multiple') then
             case when coalesce(r.est_correcte, false)
                  then least(1000, greatest(500,
                         500 + round(500 * (1 - least(1::numeric, r.temps_ms / 1000.0 / greatest(q.duree_secondes, 1))))::int))
                  else 0 end
           when q.type in ('echelle', 'nuage', 'ouverte', 'sondage', 'sondage_multiple') and r.rang = 1 then 100
           else 0 end
    from public.questions_session q
    join public.sessions s on s.id = q.session_id
   where q.id = p_question and r.question_id = q.id and s.mode_competition;
$$;

-- -----------------------------------------------------------------------------
-- export_session : le texte des propositions choisies
-- -----------------------------------------------------------------------------
create or replace function public.export_session(p_session uuid)
returns table (
  question_ordre int, question_type public.type_question, question text,
  pseudo text, table_nom text, reponse text, est_correcte boolean, temps_secondes numeric,
  repondu_le timestamptz, points integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.verifier_animateur(p_session);
  return query
    select q.ordre, q.type, case when btrim(q.enonce) = '' then '[photo]' else q.enonce end, p.pseudo, t.nom,
           case when q.type in ('qcm', 'sondage') then q.choix[(r.valeur #>> '{}')::int + 1]
                when q.type in ('qcm_multiple', 'sondage_multiple')
                  then (select string_agg(q.choix[i + 1], ' ; ' order by i)
                        from unnest(public.indices_tries(r.valeur)) as u(i))
                else r.valeur #>> '{}' end,
           r.est_correcte, round(r.temps_ms / 1000.0, 1), r.cree_le, r.points
    from public.reponses r
    join public.questions_session q on q.id = r.question_id
    join public.participants p on p.id = r.participant_id
    left join public.tables_salle t on t.id = p.table_id
    where r.session_id = p_session
    order by q.ordre, p.pseudo, r.rang;
end $$;

-- -----------------------------------------------------------------------------
-- rapport_par_jeton : réponses d'un sondage à plusieurs réponses, triées
-- -----------------------------------------------------------------------------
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
      'mes_reponses',   case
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
                         end,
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
