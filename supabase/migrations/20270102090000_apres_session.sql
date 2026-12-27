-- =============================================================================
-- Après la session : une fiche à garder, puis trois exercices (J+1, J+3, J+7)
-- Voir docs/SPEC-APRES-SESSION.md. Décisions de JF, 26/12/2026.
-- =============================================================================
-- RÈGLE FERME : un organisme est EXCLU tant que l'administration ne l'autorise pas, et chacune
-- de ses formations est éteinte tant qu'elle ne l'active pas. L'organisme commande : exclu,
-- aucune de ses formations ne peut être activée.
-- Un participant d'un organisme exclu ne voit rien et ne reçoit rien. La règle est dans
-- `apres_refus` et elle est rejouée à chaque étape, y compris juste avant chaque email.
-- =============================================================================

alter table public.suivi_organismes add column exercices_autorises boolean not null default false;
alter table public.suivi_seances    add column exercices_actifs    boolean not null default false;

-- Contenu préparé par le formateur, une fois par présentation.
create table public.apres_presentations (
  quiz_id   uuid primary key references public.quiz (id) on delete cascade,
  contenu   jsonb not null,
  actif     boolean not null default false,
  maj_le    timestamptz not null default now()
);

-- Une fiche par participant. Tout disparaît avec la session (90 jours).
create table public.apres_fiches (
  id               uuid primary key default gen_random_uuid(),
  session_id       uuid not null references public.sessions (id) on delete cascade,
  participant_id   uuid not null unique references public.participants (id) on delete cascade,
  jeton            uuid not null unique default gen_random_uuid(),   -- fiche ouverte depuis la salle
  jeton_email      uuid not null unique default gen_random_uuid(),   -- liens reçus par email : prouve l'accès à la boîte
  contenu          jsonb not null,                                   -- copie figée du contenu du formateur
  exercice         jsonb not null,                                   -- J+1 : contenu mélangé, sans la solution
  solution         jsonb not null,
  corrections      jsonb,
  action           text not null check (char_length(action) between 1 and 80),
  dates            date[] not null check (cardinality(dates) = 3),
  email            text check (char_length(email) <= 254),
  nb_inscriptions  smallint not null default 0,
  consentement_le  timestamptz,
  arretee_le       timestamptz,
  reponse          jsonb,          -- J+1
  score            numeric check (score between 0 and 1),
  faits            timestamptz[] not null default array[null, null, null]::timestamptz[],
  point            text check (point in ('reflexe', 'essaye', 'pas_encore')),   -- J+7
  nouvelles_le     timestamptz,
  cree_le          timestamptz not null default now()
);
create index on public.apres_fiches (session_id);

-- Emails : 0 = la fiche, 1 à 3 = les exercices.
create table public.apres_envois (
  id          uuid primary key default gen_random_uuid(),
  fiche_id    uuid not null references public.apres_fiches (id) on delete cascade,
  numero      smallint not null check (numero between 0 and 3),
  prevu_le    timestamptz not null,
  etat        text not null default 'programme' check (etat in ('programme', 'en_cours', 'envoye', 'echec', 'annule')),
  essais      smallint not null default 0,
  pris_le     timestamptz,
  envoye_le   timestamptz,
  unique (fiche_id, numero)
);
create index on public.apres_envois (prevu_le) where etat in ('programme', 'en_cours');

-- Aucune lecture directe : tout passe par les fonctions ci-dessous.
alter table public.apres_presentations enable row level security;
alter table public.apres_fiches enable row level security;
alter table public.apres_envois enable row level security;
revoke all on public.apres_presentations, public.apres_fiches, public.apres_envois from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Qui est exclu ?
-- -----------------------------------------------------------------------------
-- « Académie – IA » → « academie ia », entouré d'espaces pour comparer des mots entiers.
create or replace function public.apres_mots(p text)
returns text language sql immutable set search_path = '' as $$
  select ' ' || btrim(regexp_replace(
    translate(lower(coalesce(p, '')), 'àâäáãéèêëíìîïóòôöõúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', ' ', 'g')) || ' '
$$;

-- Séances du formateur le jour du lancement (heure de Bruxelles). Notion n'a pas toujours le formateur : une séance sans formateur compte aussi.
create or replace function public.apres_seances(p_formateur uuid, p_le timestamptz)
returns setof public.suivi_seances language sql stable set search_path = '' as $$
  select s.* from public.suivi_seances s
  where not s.absente_de_notion and s.statut_notion is distinct from 'Annulé' and s.debut is not null
    and (s.formateur_ids && public.suivi_fiches_du_compte(p_formateur) or coalesce(cardinality(s.formateur_ids), 0) = 0)
    and (p_le at time zone 'Europe/Brussels')::date
        between (s.debut at time zone 'Europe/Brussels')::date and (coalesce(s.fin, s.debut) at time zone 'Europe/Brussels')::date
$$;

-- null = la fiche peut être proposée. Sinon la raison. Dans le doute, on refuse.
create or replace function public.apres_refus(p_session uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  s  public.sessions;
  se public.suivi_seances;
  o  public.suivi_organismes;
  textes text;
begin
  select * into s from public.sessions where id = p_session;
  if s.id is null or s.seance_id is null then return 'sans_groupe'; end if;
  select * into se from public.suivi_seances where id = s.seance_id;
  if se.id is null or se.organisme_id is null or se.organisme_ambigu then return 'sans_groupe'; end if;
  select * into o from public.suivi_organismes where id = se.organisme_id;
  if not coalesce(o.exercices_autorises, false) then return 'organisme_exclu'; end if;
  if not se.exercices_actifs then return 'formation_eteinte'; end if;
  if coalesce(public.suivi_statut_client(se), '') not in ('confirmee', 'realisee') then return 'seance_non_confirmee'; end if;
  if not exists (select 1 from public.apres_seances(s.formateur_id, s.cree_le) x where x.id = se.id) then return 'autre_jour'; end if;

  -- Le titre ou la charte porte le nom d'un organisme exclu : la session est sans doute mal rattachée.
  textes := public.apres_mots(s.titre) || public.apres_mots((select q.titre from public.quiz q where q.id = s.quiz_id))
         || public.apres_mots((select c.nom from public.quiz q join public.chartes c on c.id = q.charte_id where q.id = s.quiz_id))
         || public.apres_mots(s.charte ->> 'nom');
  if exists (select 1 from public.suivi_organismes x
             where not x.exercices_autorises and btrim(public.apres_mots(x.nom)) <> '' and position(public.apres_mots(x.nom) in textes) > 0) then
    return 'nom_exclu';
  end if;

  -- Une séance d'un organisme exclu (ou inconnu) se tient au même moment : impossible de savoir quel groupe est dans la salle.
  if exists (select 1 from public.apres_seances(s.formateur_id, s.cree_le) x
             left join public.suivi_organismes xo on xo.id = x.organisme_id
             where x.id <> se.id and not coalesce(xo.exercices_autorises, false)
               and (x.horaire_a_confirmer
                    or s.cree_le between x.debut - interval '1 hour' and coalesce(x.fin, x.debut + interval '4 hours') + interval '1 hour')) then
    return 'seance_exclue_en_meme_temps';
  end if;
  return null;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Contenu écrit par le formateur
-- -----------------------------------------------------------------------------
-- { actions: [1 à 4], essentiel: [1 à 5], prompt,
--   jour1: { type, enonce, exercice, explication }, jour3: { titre, intro, prompt } }
-- null = complet ; sinon la phrase à afficher.
create or replace function public.apres_contenu_erreur(c jsonb)
returns text language plpgsql immutable set search_path = '' as $$
begin
  if c is null or jsonb_typeof(c) <> 'object'
     or jsonb_typeof(c -> 'actions') is distinct from 'array' or jsonb_typeof(c -> 'essentiel') is distinct from 'array'
     or jsonb_typeof(c -> 'jour1') is distinct from 'object' or jsonb_typeof(c -> 'jour3') is distinct from 'object' then
    return 'Le contenu est incomplet. Recharge la page et réessaie.';
  end if;
  if jsonb_array_length(c -> 'actions') not between 1 and 4
     or exists (select 1 from jsonb_array_elements_text(c -> 'actions') t where char_length(btrim(t)) not between 1 and 60) then
    return 'Écris une à quatre premières actions, de 60 caractères au plus.';
  end if;
  if jsonb_array_length(c -> 'essentiel') not between 1 and 5
     or exists (select 1 from jsonb_array_elements_text(c -> 'essentiel') t where char_length(btrim(t)) not between 1 and 140) then
    return 'Écris un à cinq points essentiels, de 140 caractères au plus.';
  end if;
  if char_length(btrim(coalesce(c ->> 'prompt', ''))) not between 1 and 800 then
    return 'Écris le prompt du jour (800 caractères au plus).';
  end if;
  if char_length(btrim(coalesce(c #>> '{jour1,enonce}', ''))) not between 1 and 200 then
    return 'Écris la consigne de l''exercice J+1 (200 caractères au plus).';
  end if;
  if coalesce(c #>> '{jour1,type}', '') not in ('trous', 'relier', 'classer', 'erreur', 'ordre', 'estimer')
     or not public.exercice_valide(c #>> '{jour1,type}', c #> '{jour1,exercice}') then
    return 'L''exercice J+1 est incomplet.';
  end if;
  if char_length(coalesce(c #>> '{jour1,explication}', '')) > 800 then
    return 'Le « Pourquoi ? » de l''exercice J+1 est trop long (800 caractères au plus).';
  end if;
  if char_length(btrim(coalesce(c #>> '{jour3,titre}', ''))) not between 1 and 80
     or char_length(btrim(coalesce(c #>> '{jour3,intro}', ''))) not between 1 and 200
     or char_length(btrim(coalesce(c #>> '{jour3,prompt}', ''))) not between 1 and 800 then
    return 'Complète l''exercice J+3 : un titre, une consigne et un prompt.';
  end if;
  return null;
end $$;

create or replace function public.apres_lire(p_quiz uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare a public.apres_presentations;
begin
  if not exists (select 1 from public.quiz where id = p_quiz and formateur_id = public.suivi_compte_connecte()) then
    raise exception 'Cette présentation est introuvable.' using errcode = 'P0002';
  end if;
  select * into a from public.apres_presentations where quiz_id = p_quiz;
  return jsonb_build_object('titre', (select titre from public.quiz where id = p_quiz), 'contenu', a.contenu, 'actif', coalesce(a.actif, false));
end $$;

-- Un brouillon s'enregistre incomplet ; « actif » demande un contenu complet.
create or replace function public.apres_enregistrer(p_quiz uuid, p_contenu jsonb, p_actif boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_erreur text;
begin
  if not exists (select 1 from public.quiz where id = p_quiz and formateur_id = public.suivi_compte_connecte()) then
    raise exception 'Cette présentation est introuvable.' using errcode = 'P0002';
  end if;
  if p_contenu is null or jsonb_typeof(p_contenu) <> 'object' or pg_column_size(p_contenu) > 20000 then
    raise exception 'Le contenu est trop long ou illisible.' using errcode = '22023';
  end if;
  v_erreur := public.apres_contenu_erreur(p_contenu);
  if coalesce(p_actif, false) and v_erreur is not null then raise exception '%', v_erreur using errcode = '22023'; end if;
  insert into public.apres_presentations (quiz_id, contenu, actif) values (p_quiz, p_contenu, coalesce(p_actif, false))
  on conflict (quiz_id) do update set contenu = excluded.contenu, actif = excluded.actif, maj_le = now();
end $$;

-- -----------------------------------------------------------------------------
-- 3. Rattacher une session à un groupe (formateur)
-- -----------------------------------------------------------------------------
-- Toutes les séances du jour sont montrées, même exclues : le formateur choisit le vrai groupe, pas celui qui « marche ».
create or replace function public.apres_groupes(p_quiz uuid, p_session uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_compte uuid := public.suivi_compte_connecte();
  s public.sessions;
begin
  if p_session is not null then s := public.verifier_animateur(p_session); end if;
  if not exists (select 1 from public.apres_presentations a join public.quiz q on q.id = a.quiz_id
                 where a.quiz_id = coalesce(s.quiz_id, p_quiz) and q.formateur_id = v_compte and a.actif) then
    return jsonb_build_object('actif', false, 'seances', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'actif', true, 'choisie', s.seance_id,
    'seances', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'titre', x.titre, 'organisme', o.nom, 'debut', x.debut,
                                          'horaire_a_confirmer', x.horaire_a_confirmer, 'autorise', coalesce(o.exercices_autorises, false) and x.exercices_actifs) order by x.debut)
      from public.apres_seances(v_compte, coalesce(s.cree_le, now())) x
      left join public.suivi_organismes o on o.id = x.organisme_id), '[]'::jsonb));
end $$;

-- p_seance null = aucun groupe. Renvoie la raison du refus, ou null si les exercices seront proposés.
create or replace function public.apres_rattacher(p_session uuid, p_seance uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_compte uuid := public.suivi_compte_connecte();
  s public.sessions := public.verifier_animateur(p_session);
begin
  if p_seance is not null and not exists (select 1 from public.apres_seances(v_compte, s.cree_le) x where x.id = p_seance) then
    raise exception 'Cette séance n''a pas lieu le jour de la session.' using errcode = '22023';
  end if;
  update public.sessions set seance_id = p_seance where id = s.id;
  return public.apres_refus(s.id);
end $$;

-- Seulement des totaux : jamais ce que fait une personne.
create or replace function public.apres_bilan(p_session uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.sessions := public.verifier_animateur(p_session);
begin
  return jsonb_build_object('refus', public.apres_refus(s.id)) || (
    select jsonb_build_object(
      'fiches', count(*), 'inscrits', count(consentement_le), 'arrets', count(arretee_le),
      'faits', jsonb_build_array(count(faits[1]), count(faits[2]), count(faits[3])),
      'au_moins_un', count(*) filter (where num_nonnulls(faits[1], faits[2], faits[3]) > 0),
      'essaye', count(*) filter (where point in ('reflexe', 'essaye')),
      'nouvelles', count(nouvelles_le))
    from public.apres_fiches where session_id = s.id);
end $$;

-- -----------------------------------------------------------------------------
-- 4. Participant : créer sa fiche, s'inscrire, répondre, arrêter
-- -----------------------------------------------------------------------------
-- J+1, J+3 et J+7, jamais le week-end, avec au moins deux jours entre deux exercices.
create or replace function public.apres_dates(p_jour date)
returns date[] language plpgsql immutable set search_path = '' as $$
declare
  d date;
  r date[] := '{}';
  n int;
begin
  foreach n in array array[1, 3, 7] loop
    d := p_jour + n;
    if cardinality(r) > 0 then d := greatest(d, r[cardinality(r)] + 2); end if;
    if extract(isodow from d) > 5 then d := d + (8 - extract(isodow from d)::int); end if;
    r := r || d;
  end loop;
  return r;
end $$;

create or replace function public.apres_aujourdhui()
returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Europe/Brussels')::date $$;

-- La politique de confidentialité doit être accessible avant de demander une adresse.
create or replace function public.apres_email_possible()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.parametres_generaux where id = 1 and url_confidentialite ~ '^https://')
$$;

-- Écran de fin, sur le téléphone. null = rien à proposer (organisme exclu compris) : on ne dit pas pourquoi.
create or replace function public.apres_etat(p_session uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.sessions;
  f public.apres_fiches;
  c jsonb;
begin
  if not public.participe_a(p_session) then return null; end if;
  select * into s from public.sessions where id = p_session;
  if s.etat not in ('bilan', 'terminee') or public.apres_refus(s.id) is not null then return null; end if;
  select x.* into f from public.apres_fiches x join public.participants p on p.id = x.participant_id
  where x.session_id = s.id and p.utilisateur_id = auth.uid();
  if f.id is not null then return jsonb_build_object('jeton', f.jeton, 'actions', f.contenu -> 'actions'); end if;
  select a.contenu into c from public.apres_presentations a where a.quiz_id = s.quiz_id and a.actif;
  if c is null then return null; end if;
  return jsonb_build_object('jeton', null, 'actions', c -> 'actions');
end $$;

create or replace function public.apres_creer_fiche(p_session uuid, p_action text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_etat jsonb := public.apres_etat(p_session);
  s public.sessions;
  c jsonb;
  p jsonb;
  v_jeton uuid;
begin
  if v_etat is null then raise exception 'La fiche n''est pas disponible pour cette session.' using errcode = '55000'; end if;
  if v_etat ->> 'jeton' is not null then return (v_etat ->> 'jeton')::uuid; end if;
  if char_length(btrim(coalesce(p_action, ''))) not between 1 and 80 then
    raise exception 'Choisis ou écris une première action (80 caractères au plus).' using errcode = '22023';
  end if;
  select * into s from public.sessions where id = p_session;
  select a.contenu into c from public.apres_presentations a where a.quiz_id = s.quiz_id;
  p := public.preparer_exercice((c #>> '{jour1,type}')::public.type_question, c #> '{jour1,exercice}');
  insert into public.apres_fiches (session_id, participant_id, contenu, exercice, solution, corrections, action, dates)
  select s.id, x.id, c #- '{jour1,exercice}', p -> 'contenu', p -> 'solution', p -> 'corrections', btrim(p_action), public.apres_dates(public.apres_aujourdhui())
  from public.participants x where x.session_id = s.id and x.utilisateur_id = auth.uid()
  on conflict (participant_id) do nothing;
  select f.jeton into v_jeton from public.apres_fiches f join public.participants x on x.id = f.participant_id
  where f.session_id = s.id and x.utilisateur_id = auth.uid();
  return v_jeton;
end $$;

-- Retrouve une fiche par l'un de ses deux jetons. Organisme devenu exclu : la fiche n'est plus servie.
create or replace function public.apres_trouver(p_jeton uuid)
returns public.apres_fiches language plpgsql stable security definer set search_path = '' as $$
declare f public.apres_fiches;
begin
  select * into f from public.apres_fiches where p_jeton in (jeton, jeton_email);
  if f.id is null or public.apres_refus(f.session_id) is not null then
    raise exception 'Cette fiche n''est plus disponible.' using errcode = 'P0002';
  end if;
  return f;
end $$;

create or replace function public.apres_fiche(p_jeton uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  f public.apres_fiches := public.apres_trouver(p_jeton);
  s public.sessions;
  g public.parametres_generaux;
  v_aujourdhui date := public.apres_aujourdhui();
begin
  select * into s from public.sessions where id = f.session_id;
  select * into g from public.parametres_generaux where id = 1;
  return jsonb_build_object(
    'titre', s.titre, 'date', s.cree_le, 'expire_le', s.cree_le + make_interval(days => s.retention_jours),
    'adresse', coalesce(s.charte ->> 'adresse', 'tu'), 'charte', s.charte,
    'pseudo', (select pseudo from public.participants where id = f.participant_id),
    'action', f.action, 'essentiel', f.contenu -> 'essentiel', 'prompt', f.contenu ->> 'prompt',
    'inscrit', f.email is not null and f.arretee_le is null, 'arretee', f.arretee_le is not null,
    'email_possible', public.apres_email_possible(), 'url_confidentialite', g.url_confidentialite,
    'exercices', (select jsonb_agg(jsonb_build_object('numero', n, 'date', f.dates[n], 'disponible', f.dates[n] <= v_aujourdhui, 'fait', f.faits[n] is not null) order by n)
                  from generate_series(1, 3) n),
    'jour1', case when f.dates[1] <= v_aujourdhui then
       jsonb_build_object('type', f.contenu #>> '{jour1,type}', 'enonce', f.contenu #>> '{jour1,enonce}', 'exercice', f.exercice)
       || case when f.faits[1] is null then '{}'::jsonb else
            jsonb_build_object('reponse', f.reponse, 'solution', f.solution, 'corrections', f.corrections, 'explication', nullif(btrim(coalesce(f.contenu #>> '{jour1,explication}', '')), '')) end end,
    'jour3', case when f.dates[2] <= v_aujourdhui then f.contenu -> 'jour3' end,
    'point', f.point,
    -- Seulement depuis un lien reçu par email : la personne a prouvé que la boîte est la sienne.
    'nouvelles', case when coalesce(g.newsletter_active, false) and f.email is not null and p_jeton = f.jeton_email
                      then jsonb_build_object('inscrit', f.nouvelles_le is not null) end);
end $$;

-- Renvoie le jeton « de la salle » : celui de l'email ne se découvre que dans la boîte mail.
create or replace function public.apres_inscrire(p_jeton uuid, p_email text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  f public.apres_fiches := public.apres_trouver(p_jeton);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_dates date[] := public.apres_dates(public.apres_aujourdhui());
begin
  if not public.apres_email_possible() then
    raise exception 'L''envoi par email n''est pas disponible. Ajoute plutôt les dates à ton agenda.' using errcode = '55000';
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s<>",;:]+@[^@\s<>",;:]+\.[a-z0-9-]{2,}$' then
    raise exception 'Cette adresse email ne semble pas valide. Vérifie-la et réessaie.' using errcode = '22023';
  end if;
  perform 1 from public.apres_fiches where id = f.id for update;
  select * into f from public.apres_fiches where id = f.id;
  if f.email = v_email and f.arretee_le is null then return f.jeton; end if;   -- double clic
  if f.nb_inscriptions >= 3 then
    raise exception 'Tu as déjà changé d''adresse plusieurs fois. Ta fiche reste disponible ici.' using errcode = '53400';
  end if;
  -- Un nouveau lien pour une nouvelle adresse : l'ancienne boîte ne donne plus accès à la fiche.
  update public.apres_fiches
     set email = v_email, consentement_le = now(), arretee_le = null, nb_inscriptions = nb_inscriptions + 1,
         jeton_email = gen_random_uuid(), dates = case when num_nonnulls(faits[1], faits[2], faits[3]) = 0 then v_dates else dates end
   where id = f.id returning * into f;
  delete from public.apres_envois where fiche_id = f.id;
  insert into public.apres_envois (fiche_id, numero, prevu_le) values (f.id, 0, now());
  insert into public.apres_envois (fiche_id, numero, prevu_le)
  select f.id, n, (f.dates[n] + time '08:30') at time zone 'Europe/Brussels' from generate_series(1, 3) n
  where f.faits[n] is null and f.dates[n] > public.apres_aujourdhui();
  return f.jeton;
end $$;

-- Un clic suffit. L'adresse est effacée tout de suite. Marche aussi quand la fiche n'est plus servie.
create or replace function public.apres_arreter(p_jeton uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_fiche uuid;
begin
  update public.apres_fiches set arretee_le = coalesce(arretee_le, now()), email = null
  where p_jeton in (jeton, jeton_email) returning id into v_fiche;
  update public.apres_envois set etat = 'annule' where fiche_id = v_fiche and etat = 'programme';
end $$;

create or replace function public.apres_repondre(p_jeton uuid, p_numero int, p_valeur jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  f public.apres_fiches := public.apres_trouver(p_jeton);
  v_type public.type_question := (f.contenu #>> '{jour1,type}')::public.type_question;
begin
  if p_numero is null or p_numero not between 1 and 3 or f.dates[p_numero] > public.apres_aujourdhui() then
    raise exception 'Cet exercice n''est pas encore ouvert.' using errcode = '55000';
  end if;
  if p_numero = 1 and f.faits[1] is null then
    if p_valeur is null or jsonb_typeof(p_valeur) <> 'array' or jsonb_array_length(p_valeur) <> jsonb_array_length(f.solution)
       or exists (select 1 from jsonb_array_elements(p_valeur) v where jsonb_typeof(v) <> 'number' or v #>> '{}' !~ '^-?[0-9]{1,10}$') then
      raise exception 'Ta réponse est incomplète. Vérifie-la et réessaie.' using errcode = '22023';
    end if;
    update public.apres_fiches
       set reponse = p_valeur, score = public.score_exercice(v_type, exercice, solution, p_valeur), faits[1] = now()
     where id = f.id and faits[1] is null;
  elsif p_numero = 2 then
    update public.apres_fiches set faits[2] = now() where id = f.id and faits[2] is null;
  elsif p_numero = 3 then
    if coalesce(p_valeur #>> '{}', '') not in ('reflexe', 'essaye', 'pas_encore') then
      raise exception 'Choisis une réponse.' using errcode = '22023';
    end if;
    update public.apres_fiches set point = p_valeur #>> '{}', faits[3] = coalesce(faits[3], now()) where id = f.id;
  end if;
  return public.apres_fiche(p_jeton);
end $$;

-- -----------------------------------------------------------------------------
-- 5. Envoi des emails (fonction Edge `apres-session`, service_role)
-- -----------------------------------------------------------------------------
-- Prend les emails dont l'heure est venue. La règle d'exclusion est rejouée ici, à chaque email :
-- un organisme exclu entre-temps arrête les envois et efface les adresses.
create or replace function public.apres_a_envoyer(p_jeton uuid default null, p_limite int default 40)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v public.apres_envois;
  f public.apres_fiches;
  s public.sessions;
  r jsonb := '[]'::jsonb;
begin
  for v in
    select e.* from public.apres_envois e join public.apres_fiches x on x.id = e.fiche_id
    where (e.etat = 'programme' or (e.etat = 'en_cours' and e.pris_le < now() - interval '15 minutes'))
      and e.prevu_le <= now() and (p_jeton is null or p_jeton = x.jeton)
    order by e.prevu_le limit least(greatest(p_limite, 1), 100) for update of e skip locked
  loop
    select * into f from public.apres_fiches where id = v.fiche_id;
    if public.apres_refus(f.session_id) is not null then
      update public.apres_envois set etat = 'annule' where fiche_id = f.id and etat in ('programme', 'en_cours');
      update public.apres_fiches set email = null, arretee_le = coalesce(arretee_le, now()) where id = f.id;
      continue;
    end if;
    -- Arrêté, adresse effacée, politique de confidentialité retirée, exercice déjà fait, ou trop tard (panne) : on n'envoie pas.
    if f.email is null or f.arretee_le is not null or not public.apres_email_possible()
       or v.essais >= 4 or v.prevu_le < now() - interval '2 days' or (v.numero > 0 and f.faits[greatest(v.numero, 1)] is not null) then
      update public.apres_envois set etat = case when v.essais >= 4 then 'echec' else 'annule' end where id = v.id;
      continue;
    end if;
    update public.apres_envois set etat = 'en_cours', essais = essais + 1, pris_le = now() where id = v.id;
    select * into s from public.sessions where id = f.session_id;
    r := r || jsonb_build_object(
      'id', v.id, 'numero', v.numero, 'email', f.email, 'jeton', f.jeton_email, 'titre', s.titre, 'date', s.cree_le,
      'adresse', coalesce(s.charte ->> 'adresse', 'tu'), 'dates', to_jsonb(f.dates), 'action', f.action,
      'pseudo', (select pseudo from public.participants where id = f.participant_id),
      'formateur', (select nom from public.formateurs where id = s.formateur_id),
      'enonce', f.contenu #>> '{jour1,enonce}', 'jour3', f.contenu #>> '{jour3,titre}',
      'repondre_a', (select repondre_a from public.suivi_reglages limit 1),
      'url_confidentialite', (select url_confidentialite from public.parametres_generaux where id = 1));
  end loop;
  return r;
end $$;

create or replace function public.apres_noter_envoi(p_envoi uuid, p_envoye boolean)
returns void language sql volatile security definer set search_path = '' as $$
  update public.apres_envois
     set etat = case when p_envoye then 'envoye' when essais >= 4 then 'echec' else 'programme' end,
         envoye_le = case when p_envoye then now() end,
         prevu_le = case when p_envoye then prevu_le else now() + interval '30 minutes' end
   where id = p_envoi and etat = 'en_cours';
$$;

-- Nouvelles de REVOLia : le jeton d'email vaut confirmation (il n'existe que dans la boîte de la personne).
create or replace function public.newsletter_confirmer(p_jeton uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d  public.demandes_rapport;
  f  public.apres_fiches;
begin
  select * into f from public.apres_fiches where jeton_email = p_jeton for update;
  if f.id is not null then
    if f.email is null or public.apres_refus(f.session_id) is not null
       or not coalesce((select newsletter_active from public.parametres_generaux where id = 1), false) then
      raise exception 'Ce lien n''est plus valide.' using errcode = 'P0002';
    end if;
    update public.apres_fiches set nouvelles_le = coalesce(nouvelles_le, now()) where id = f.id;
    return jsonb_build_object('email', f.email, 'deja_confirmee', f.nouvelles_le is not null);
  end if;

  select * into d from public.demandes_rapport where jeton_newsletter = p_jeton for update;
  if not found or not (public.rapport_regles(d.session_id)->>'newsletter_proposee')::boolean then
    raise exception 'Ce lien n''est plus valide.' using errcode = 'P0002';
  end if;
  if d.newsletter_confirmee_le is not null then
    return jsonb_build_object('email', d.email, 'deja_confirmee', true);
  end if;
  update public.demandes_rapport set newsletter_confirmee_le = now() where id = d.id;
  return jsonb_build_object('email', d.email, 'deja_confirmee', false);
end $$;

-- L'adresse disparaît 30 jours après le dernier exercice. Le reste suit la session.
create or replace function public.apres_purger()
returns int language plpgsql volatile security definer set search_path = '' as $$
declare n int;
begin
  update public.apres_fiches set email = null where email is not null and dates[3] < public.apres_aujourdhui() - 30;
  get diagnostics n = row_count;
  return n;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Administration : un réglage par organisme, puis un par formation
-- -----------------------------------------------------------------------------
create or replace function public.apres_admin_etat()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  return jsonb_build_object(
    'organismes', coalesce((select jsonb_agg(id) from public.suivi_organismes where exercices_autorises), '[]'::jsonb),
    'seances', coalesce((select jsonb_agg(id) from public.suivi_seances where exercices_actifs), '[]'::jsonb));
end $$;

-- Coupe tout de suite les envois de ces séances et efface les adresses.
create or replace function public.apres_couper(p_seances uuid[])
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.apres_envois e set etat = 'annule'
    from public.apres_fiches f join public.sessions s on s.id = f.session_id
   where e.fiche_id = f.id and s.seance_id = any (p_seances) and e.etat in ('programme', 'en_cours');
  update public.apres_fiches f set email = null, arretee_le = coalesce(f.arretee_le, now())
    from public.sessions s
   where s.id = f.session_id and s.seance_id = any (p_seances) and f.email is not null;
end $$;

-- Exclure un organisme éteint aussi toutes ses formations : il faudra les réactiver exprès.
create or replace function public.apres_admin_regler_organisme(p_organisme uuid, p_autorise boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  update public.suivi_organismes set exercices_autorises = coalesce(p_autorise, false), maj_le = now() where id = p_organisme;
  if not found then raise exception 'Organisme introuvable.' using errcode = 'P0002'; end if;
  if not coalesce(p_autorise, false) then
    perform public.apres_couper(array(select id from public.suivi_seances where organisme_id = p_organisme));
    update public.suivi_seances set exercices_actifs = false where organisme_id = p_organisme and exercices_actifs;
  end if;
end $$;

create or replace function public.apres_admin_regler_seance(p_seance uuid, p_actif boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  if not exists (select 1 from public.suivi_seances where id = p_seance) then raise exception 'Séance introuvable.' using errcode = 'P0002'; end if;
  if coalesce(p_actif, false) and not exists (
       select 1 from public.suivi_seances s join public.suivi_organismes o on o.id = s.organisme_id where s.id = p_seance and o.exercices_autorises) then
    raise exception 'Cet organisme est exclu des exercices. Autorise-le d''abord dans sa fiche.' using errcode = '22023';
  end if;
  update public.suivi_seances set exercices_actifs = coalesce(p_actif, false) where id = p_seance;
  if not coalesce(p_actif, false) then perform public.apres_couper(array[p_seance]); end if;
end $$;

-- -----------------------------------------------------------------------------
-- 7. Droits et planification
-- -----------------------------------------------------------------------------
revoke execute on function public.apres_mots(text), public.apres_seances(uuid, timestamptz), public.apres_refus(uuid), public.apres_contenu_erreur(jsonb),
  public.apres_lire(uuid), public.apres_enregistrer(uuid, jsonb, boolean), public.apres_groupes(uuid, uuid), public.apres_rattacher(uuid, uuid),
  public.apres_bilan(uuid), public.apres_dates(date), public.apres_aujourdhui(), public.apres_email_possible(), public.apres_etat(uuid),
  public.apres_creer_fiche(uuid, text), public.apres_trouver(uuid), public.apres_fiche(uuid), public.apres_inscrire(uuid, text), public.apres_arreter(uuid),
  public.apres_repondre(uuid, int, jsonb), public.apres_a_envoyer(uuid, int), public.apres_noter_envoi(uuid, boolean), public.apres_purger(),
  public.apres_admin_etat(), public.apres_couper(uuid[]), public.apres_admin_regler_organisme(uuid, boolean), public.apres_admin_regler_seance(uuid, boolean),
  public.newsletter_confirmer(uuid) from public, anon, authenticated;
grant execute on function public.apres_lire(uuid), public.apres_enregistrer(uuid, jsonb, boolean), public.apres_groupes(uuid, uuid), public.apres_rattacher(uuid, uuid),
  public.apres_bilan(uuid), public.apres_etat(uuid), public.apres_creer_fiche(uuid, text), public.apres_admin_etat(),
  public.apres_admin_regler_organisme(uuid, boolean), public.apres_admin_regler_seance(uuid, boolean) to authenticated;
-- Page de la fiche, sans connexion : le jeton secret est la clé.
grant execute on function public.apres_fiche(uuid), public.apres_inscrire(uuid, text), public.apres_arreter(uuid), public.apres_repondre(uuid, int, jsonb) to anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.apres_a_envoyer(uuid, int), public.apres_noter_envoi(uuid, boolean), public.apres_arreter(uuid), public.newsletter_confirmer(uuid) to service_role;
  end if;
end $$;

-- L'appel de la fonction d'envoi (toutes les 15 minutes) se planifie en ligne : supabase/deploiement/planifier_emails_apres.sql.
select cron.schedule('revolia-live-apres-purge', '7 4 * * *', 'select public.apres_purger()');
