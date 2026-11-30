-- =============================================================================
-- Question précédente + mode compétition (points et classement)
-- (voir docs/SPEC-PRECEDENTE-COMPETITION.md, sections A et B)
--
-- A. Le formateur peut revenir à la question précédente : les résultats d'une
--    question déjà fermée sont ré-affichés ; une question ouverte est annulée
--    (réponses effacées, elle pourra être reposée). Personne ne peut répondre
--    à nouveau à une question fermée.
-- B. Option « mode compétition » par quiz (éteinte par défaut) : points calculés
--    par le serveur au moment de la réponse, top 5 et rang personnel.
--    La jauge collective, les mentions et le bilan restent actifs dans les deux modes.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- B1. Données
--   quiz.mode_competition : éditable par le propriétaire (politique « formateur gère
--     ses quiz » et droits de la table déjà en place) ; copié dans la session au lancement.
--   reponses.points : 0 pendant la question, calculé à la fermeture ; lisible comme le reste de la ligne (chacun ne voit que ses propres
--     réponses, le formateur voit celles de sa session). Jamais renvoyé par une fonction
--     pour un autre participant.
-- -----------------------------------------------------------------------------
alter table public.quiz
  add column mode_competition boolean not null default false;
alter table public.sessions
  add column mode_competition boolean not null default false,
  add column affichage text not null default 'resultats'
    constraint sessions_affichage_valide check (affichage in ('resultats', 'classement'));
alter table public.reponses
  add column points integer not null default 0 check (points >= 0);

-- -----------------------------------------------------------------------------
-- Classement (interne : jamais exposé tel quel, seules les fonctions ci-dessous
-- en tirent le top 5 et le rang personnel).
-- Score = somme des points des questions FERMÉES ; rang = rank() (ex æquo = même rang).
-- Un participant exclu est supprimé : il n'est plus classé. Les participants à 0 point le sont.
-- -----------------------------------------------------------------------------
create or replace function public.classement_session(p_session uuid)
returns table (participant_id uuid, pseudo text, score int, rang int)
language sql stable security definer set search_path = '' as $$
  select p.id, p.pseudo,
         coalesce(sum(r.points), 0)::int,
         (rank() over (order by coalesce(sum(r.points), 0) desc))::int
  from public.participants p
  left join (public.reponses r
             join public.questions_session qs on qs.id = r.question_id and qs.fermee_le is not null)
         on r.participant_id = p.id
  where p.session_id = p_session
  group by p.id, p.pseudo;
$$;
revoke execute on function public.classement_session(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- A. Affichage des résultats d'une question (interne, sans contrôle de l'appelant :
--    les fonctions publiques vérifient avant). Rien d'autre ne change : réponses,
--    jauge, mentions et points restent intacts.
-- -----------------------------------------------------------------------------
create or replace function public.afficher_resultats_question(p_session uuid, p_question uuid)
returns void language sql volatile security definer set search_path = '' as $$
  update public.sessions
     set etat = 'resultats',
         question_courante_id = p_question,
         affichage = 'resultats',
         rendu_projete_id = null
   where id = p_session;
$$;
revoke execute on function public.afficher_resultats_question(uuid, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Fonctions modifiées : chacune repart de sa dernière définition
-- -----------------------------------------------------------------------------
-- -----------------------------------------------------------------------------
-- Points d'une question qui vient d'être fermée (interne). Barème :
--  QCM simple ou multiple exact : 500 + round(500 × (1 − t/durée)), borné 500..1000 ; sinon 0.
--  Échelle, nuage, ouverte : 100 de participation, sur la réponse de rang 1 seulement.
--  Atelier : 0. Sans effet hors mode compétition.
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
           when q.type in ('echelle', 'nuage', 'ouverte') and r.rang = 1 then 100
           else 0 end
    from public.questions_session q
    join public.sessions s on s.id = q.session_id
   where q.id = p_question and r.question_id = q.id and s.mode_competition;
$$;
revoke execute on function public.calculer_points_question(uuid) from public, anon, authenticated;

-- cloturer_session : dernière définition 20261124000020 + points de la question fermée
create or replace function public.cloturer_session(p_session uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.sessions;
  q public.questions_session;
begin
  select * into s from public.sessions where id = p_session for update;
  if not found or s.etat = 'terminee' then return; end if;

  if s.etat = 'question' then
    select * into q from public.questions_session where id = s.question_courante_id;
    if found then
      update public.questions_session set fermee_le = now() where id = q.id;
      if q.type = 'qcm' then
        update public.reponses
           set est_correcte = ((valeur #>> '{}')::int = q.bonne_reponse)
         where question_id = q.id;
      elsif q.type = 'qcm_multiple' then
        update public.reponses
           set est_correcte = (public.indices_tries(valeur) = public.indices_tries(q.bonnes_reponses))
         where question_id = q.id;
      end if;
      perform public.calculer_points_question(q.id);
    end if;
  end if;

  if s.etat <> 'bilan' then
    perform public.calculer_mentions(p_session);
  end if;

  update public.sessions
     set etat = 'terminee',
         terminee_le = coalesce(terminee_le, now()),
         fin_reponses_le = least(fin_reponses_le, now()),
         rendu_projete_id = null
   where id = s.id;
end $$;
revoke execute on function public.cloturer_session(uuid) from public, anon, authenticated;

-- lancer_session : dernière définition 20261124000020 + mode_competition copié du quiz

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

  insert into public.sessions (formateur_id, quiz_id, titre, code, mode_tables, celebrations, mode_competition)
  values (auth.uid(), qz.id, qz.titre, qz.code, p_mode_tables, qz.celebrations, qz.mode_competition)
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
    perform public.fermer_question(p_session);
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

  update public.questions_session set ouverte_le = now() where id = q.id;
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

create or replace function public.fermer_question(p_session uuid)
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
  if q.type = 'qcm' then
    update public.reponses
       set est_correcte = ((valeur #>> '{}')::int = q.bonne_reponse)
     where question_id = q.id;
  elsif q.type = 'qcm_multiple' then
    update public.reponses
       set est_correcte = (public.indices_tries(valeur) = public.indices_tries(q.bonnes_reponses))
     where question_id = q.id;
  end if;
  perform public.calculer_points_question(q.id);
  update public.sessions
     set etat = 'resultats', affichage = 'resultats', fin_reponses_le = least(fin_reponses_le, now()),
         rendu_projete_id = null   -- on n'affiche plus de rendu une fois l'atelier terminé
   where id = s.id;
  return public.etat_session(s.id);
end $$;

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
    when 'qcm', 'echelle' then
      begin
        nombre := (p_valeur #>> '{}')::int;
      exception when others then
        raise exception 'Réponse invalide. Touche une des propositions.' using errcode = '22023';
      end;
      if (q.type = 'qcm' and (nombre < 0 or nombre >= array_length(q.choix, 1)))
         or (q.type = 'echelle' and (nombre < 1 or nombre > 5)) then
        raise exception 'Réponse invalide. Touche une des propositions.' using errcode = '22023';
      end if;
      valeur := to_jsonb(nombre);
    when 'qcm_multiple' then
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
      if q.annoncer_nombre and cardinality(indices) <> cardinality(q.bonnes_reponses) then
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

create or replace function public.passer_au_bilan(p_session uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.sessions := public.verifier_animateur(p_session);
begin
  if s.etat = 'question' then
    perform public.fermer_question(p_session);
  end if;
  perform public.calculer_mentions(p_session);
  update public.sessions set etat = 'bilan', affichage = 'resultats' where id = s.id;
  return public.etat_session(s.id);
end $$;

create or replace function public.bilan_session(p_session uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'jauge',           public.jauge_session(p_session),
    'nb_participants', (select count(*) from public.participants where session_id = p_session),
    'nb_reponses',     (select count(*) from public.reponses where session_id = p_session),
    'taux_reussite_qcm', (select round(100.0 * count(*) filter (where r.est_correcte) / nullif(count(*), 0))
                          from public.reponses r
                          join public.questions_session q on q.id = r.question_id
                          where r.session_id = p_session and q.type in ('qcm', 'qcm_multiple')),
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
  -- Mode compétition : les 5 premières places (jamais la liste complète)
  || case when (select mode_competition from public.sessions where id = p_session)
          then jsonb_build_object('podium', coalesce((
                 select jsonb_agg(jsonb_build_object('rang', c.rang, 'pseudo', c.pseudo, 'score', c.score)
                                  order by c.rang, lower(c.pseudo))
                 from (select * from public.classement_session(p_session) order by rang, lower(pseudo) limit 5) c),
                 '[]'::jsonb))
          else '{}'::jsonb end;
$$;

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
    'jauge',           public.jauge_session(s.id)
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

drop function public.export_session(uuid);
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
           case when q.type = 'qcm' then q.choix[(r.valeur #>> '{}')::int + 1]
                when q.type = 'qcm_multiple'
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
-- A. Revenir à la question précédente (formateur qui anime la session, ou admin)
-- -----------------------------------------------------------------------------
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
    update public.questions_session set ouverte_le = null, fermee_le = null where id = q.id;
    update public.sessions set fin_reponses_le = null where id = s.id;
  end if;

  perform public.afficher_resultats_question(s.id, prec.id);

  if public.anime_session(s.id) then
    return public.etat_session(s.id);
  end if;
  return jsonb_build_object('session_id', s.id, 'etat', 'resultats');
end $$;

-- -----------------------------------------------------------------------------
-- B. Afficher / masquer le classement sur l'écran projeté
-- -----------------------------------------------------------------------------
create or replace function public.afficher_classement(p_session uuid, p_afficher boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.sessions := public.verifier_animateur(p_session);
begin
  if not s.mode_competition then
    raise exception 'Le mode compétition n''est pas activé pour ce quiz.' using errcode = '55000';
  end if;
  if s.etat <> 'resultats' then
    raise exception 'Le classement s''affiche avec les résultats d''une question.' using errcode = '55000';
  end if;
  update public.sessions
     set affichage = case when coalesce(p_afficher, false) then 'classement' else 'resultats' end
   where id = s.id;
  return public.etat_session(s.id);
end $$;

-- -----------------------------------------------------------------------------
-- Droits d'exécution
-- -----------------------------------------------------------------------------
revoke execute on function
  public.revenir_question_precedente(uuid), public.afficher_classement(uuid, boolean),
  public.export_session(uuid)
from public, anon;
grant execute on function
  public.revenir_question_precedente(uuid), public.afficher_classement(uuid, boolean),
  public.export_session(uuid)
to authenticated;
