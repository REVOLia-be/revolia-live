-- =============================================================================
-- REVOLia Live — Connecteur d'administration (étape 1 : socle et participants)
-- =============================================================================
-- Plan validé par JF le 24/12/2026. Voir docs/SPEC-CONNECTEUR-ADMINISTRATION.md.
-- Une clé remise à Claude ou ChatGPT porte l'identité complète du compte : c'est ici, dans la base, qu'on la limite.
--   1. Verrou : une application connectée n'a JAMAIS les droits d'administration de l'écran (est_admin devient faux).
--   2. Seules portes ouvertes : les fonctions admin_ia_*, pour un administrateur ET une application qu'il a autorisée.
--   3. Aucune écriture sans aperçu enregistré ici ; une trace de tout.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Le verrou
-- -----------------------------------------------------------------------------
-- Identifiant de l'application connectée (Claude, ChatGPT…) ; null quand la personne utilise le site elle-même.
create or replace function public.application_connectee()
returns text language sql stable set search_path = '' as $$
  select nullif(auth.jwt() ->> 'client_id', '')
$$;

-- Le compte est administrateur, quel que soit le moyen de connexion. Ne donne aucun droit à lui seul :
-- ne l'utiliser que pour les chartes (le connecteur des quiz en a besoin) et les fonctions admin_ia_*.
create or replace function public.est_compte_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.formateurs where id = auth.uid() and actif and est_admin);
$$;
revoke execute on function public.application_connectee(), public.est_compte_admin() from public, anon;
grant execute on function public.application_connectee(), public.est_compte_admin() to authenticated;

create or replace function public.est_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.application_connectee() is null and public.est_compte_admin();
$$;

-- Planning, agendas et participants d'un formateur : l'écran seulement, pas une application connectée.
create or replace function public.suivi_compte_connecte()
returns uuid language plpgsql stable set search_path = '' as $$
begin
  if not public.est_formateur() or public.application_connectee() is not null then
    raise exception 'Réservé aux formateurs. Reconnecte-toi, puis réessaie.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- Le connecteur des quiz garde ce qu'il savait faire : un administrateur y choisit parmi toutes les chartes.
alter policy "admin lit les chartes" on public.chartes using (public.est_compte_admin());
create or replace function public.verifier_charte_quiz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.charte_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.charte_id is not distinct from old.charte_id then return new; end if;
  if public.est_compte_admin() then return new; end if;
  if exists (select 1 from public.chartes_formateurs
             where charte_id = new.charte_id and formateur_id = new.formateur_id) then
    return new;
  end if;
  raise exception 'Cette charte graphique ne t''est pas attribuée.' using errcode = '42501';
end $$;
create or replace function public.mes_chartes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_formateur() then
    raise exception 'Réservé aux formateurs.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',             c.id,
      'nom',            c.nom,
      'adresse',        c.adresse,
      'couleurs',       jsonb_build_object('principale', c.couleur_principale, 'foncee', c.couleur_foncee,
                                           'accent', c.couleur_accent, 'fond', c.couleur_fond),
      'logo_clair_url', public.url_publique_stockage('chartes', c.logo_clair),
      'logo_fonce_url', public.url_publique_stockage('chartes', c.logo_fonce),
      'police_titres',  public.police_avec_urls(c.police_titres),
      'police_texte',   public.police_avec_urls(c.police_texte),
      'graisse_titres', c.graisse_titres,
      'taille_logo',    c.taille_logo) order by lower(c.nom))
    from public.chartes c
    where public.est_compte_admin()
       or exists (select 1 from public.chartes_formateurs cf where cf.charte_id = c.id and cf.formateur_id = auth.uid())), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 2. Réglages et données
-- -----------------------------------------------------------------------------
alter table public.suivi_organismes add column participants_ia boolean not null default false;

-- Les applications que l'administrateur a autorisées à administrer. Pas de ligne = refus.
create table public.admin_ia_applications (
  client_id    text not null check (char_length(client_id) between 1 and 200),
  compte_id    uuid not null references public.formateurs (id) on delete cascade,
  nom          text not null default '',
  autorisee_le timestamptz not null default now(),
  primary key (client_id, compte_id)
);

-- Ce qui sera enregistré si la personne dit oui. Une seule fois, pendant 15 minutes. Effacé dès l'enregistrement.
create table public.admin_ia_apercus (
  id           uuid primary key default gen_random_uuid(),
  client_id    text not null,
  compte_id    uuid not null references public.formateurs (id) on delete cascade,
  action       text not null check (action in ('ajouter', 'corriger', 'complete')),
  organisme_id uuid not null references public.suivi_organismes (id) on delete cascade,
  seance_id    uuid not null references public.suivi_seances (id) on delete cascade,
  donnees      jsonb not null,
  resume       text not null,
  -- L'état de la formation au moment de l'aperçu : s'il change, il faut un nouvel aperçu.
  etat         text not null,
  expire_le    timestamptz not null default now() + interval '15 minutes'
);

-- Trace, sans nom ni adresse de participant (ils sont dans l'historique de la séance).
create table public.admin_ia_journal (
  id           bigint generated always as identity primary key,
  le           timestamptz not null default now(),
  compte_id    uuid references public.formateurs (id) on delete set null,
  application  text not null default '',
  action       text not null,
  organisme_id uuid references public.suivi_organismes (id) on delete set null,
  seance_id    uuid references public.suivi_seances (id) on delete set null,
  details      jsonb not null default '{}'::jsonb
);
create index on public.admin_ia_journal (le desc);

alter table public.admin_ia_applications enable row level security;
alter table public.admin_ia_apercus      enable row level security;
alter table public.admin_ia_journal      enable row level security;
revoke all on public.admin_ia_applications, public.admin_ia_apercus, public.admin_ia_journal from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Côté écran : autoriser, régler, relire (est_admin est faux pour une application connectée)
-- -----------------------------------------------------------------------------
create or replace function public.admin_ia_etat()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  return jsonb_build_object(
    'applications', coalesce((select jsonb_agg(a.client_id) from public.admin_ia_applications a where a.compte_id = auth.uid()), '[]'::jsonb),
    'organismes', coalesce((select jsonb_agg(o.id) from public.suivi_organismes o where o.participants_ia), '[]'::jsonb));
end $$;

create or replace function public.admin_ia_regler_application(p_client text, p_nom text, p_autorisee boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  if coalesce(p_autorisee, false) then
    insert into public.admin_ia_applications (client_id, compte_id, nom)
    values (btrim(p_client), auth.uid(), left(public.suivi_texte_net(p_nom), 40))
    on conflict (client_id, compte_id) do update set nom = excluded.nom;
  else
    delete from public.admin_ia_applications where client_id = btrim(p_client) and compte_id = auth.uid();
    delete from public.admin_ia_apercus where client_id = btrim(p_client) and compte_id = auth.uid();
  end if;
end $$;

create or replace function public.suivi_admin_regler_participants_ia(p_organisme uuid, p_actif boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  update public.suivi_organismes set participants_ia = coalesce(p_actif, false), maj_le = now() where id = p_organisme;
  if not found then raise exception 'Organisme introuvable.' using errcode = 'P0002'; end if;
end $$;

create or replace function public.admin_ia_historique()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.le desc, x.id desc) from (
      select j.id, j.le, j.application, j.action, j.details, j.seance_id as seance, s.titre, s.debut, o.nom as organisme
      from public.admin_ia_journal j
      left join public.suivi_seances s on s.id = j.seance_id
      left join public.suivi_organismes o on o.id = j.organisme_id
      order by j.le desc, j.id desc limit 100) x), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 4. Côté connecteur : outils internes
-- -----------------------------------------------------------------------------
-- Appelé en premier par chaque fonction du connecteur. Renvoie l'application autorisée.
create or replace function public.admin_ia_exiger()
returns public.admin_ia_applications language plpgsql stable set search_path = '' as $$
declare v public.admin_ia_applications;
begin
  if not public.est_compte_admin() then
    raise exception 'Ce connecteur est réservé à l''administration de REVOLia Live.' using errcode = '42501';
  end if;
  select a.* into v from public.admin_ia_applications a
  where a.client_id = public.application_connectee() and a.compte_id = auth.uid();
  if v.client_id is null then
    raise exception 'L''administration n''est pas autorisée pour cette application. Dans REVOLia Live, ouvre « Applications connectées » et active « Administration » pour elle.' using errcode = '42501';
  end if;
  return v;
end $$;

create or replace function public.admin_ia_date(p timestamptz)
returns text language sql stable set search_path = '' as $$
  select to_char(p at time zone 'Europe/Brussels', 'YYYY-MM-DD HH24:MI')
$$;

create or replace function public.admin_ia_noter(a public.admin_ia_applications, p_action text, p_organisme uuid, p_seance uuid, p_details jsonb default '{}'::jsonb)
returns void language sql volatile set search_path = '' as $$
  insert into public.admin_ia_journal (compte_id, application, action, organisme_id, seance_id, details)
  values (a.compte_id, a.nom, p_action, p_organisme, p_seance, p_details)
$$;

-- La formation d'une séance, si l'IA a le droit d'y travailler ; sinon une phrase qui dit quoi régler.
create or replace function public.admin_ia_formation(p_seance uuid, out organisme public.suivi_organismes, out seances uuid[], out etat text)
language plpgsql stable set search_path = '' as $$
begin
  select o.* into organisme from public.suivi_seances s join public.suivi_organismes o on o.id = s.organisme_id
  where s.id = p_seance and not s.absente_de_notion;
  select array_agg(x.id order by x.debut nulls last, x.id) into seances from public.suivi_seances_formation(p_seance) x;
  if organisme.id is null or seances is null or not (p_seance = any (seances)) then
    raise exception 'Formation introuvable, annulée ou sans organisme clair. Cherche-la à nouveau avec lister_formations.' using errcode = 'P0002';
  end if;
  if not organisme.inscriptions then
    raise exception 'Les inscriptions ne sont pas activées pour « % ». Réglage : Suivi clients, fiche de l''organisme, « Inscriptions dans REVOLia Live ».', organisme.nom using errcode = '42501';
  end if;
  if not organisme.participants_ia then
    raise exception 'Les participants de « % » ne sont pas accessibles à l''IA. Réglage : Suivi clients, fiche de l''organisme, « Participants accessibles à l''IA ». Sans lui, passe par la grille de REVOLia Live.', organisme.nom using errcode = '42501';
  end if;
  select md5(organisme.id::text || organisme.emails_participants || string_agg(s.id::text || coalesce(s.debut::text, '') || s.statut_notion, ',' order by s.id)) into etat
  from public.suivi_seances s where s.id = any (seances);
end $$;

-- -----------------------------------------------------------------------------
-- 5. Côté connecteur : consulter
-- -----------------------------------------------------------------------------
create or replace function public.admin_ia_verifier()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare a public.admin_ia_applications;
begin
  a := public.admin_ia_exiger();
  return jsonb_build_object('autorisee', true, 'application', a.nom, 'autorisee_le', public.admin_ia_date(a.autorisee_le));
end $$;

create or replace function public.admin_ia_organismes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_ia_exiger();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'nom', o.nom, 'page_client', o.suivi_client, 'emails_organisme', o.mode_email,
      'inscriptions_actives', o.inscriptions, 'participants_accessibles_ia', o.participants_ia, 'emails_participants', o.emails_participants,
      'seances_a_venir', (select count(*) from public.suivi_seances s where s.organisme_id = o.id and not s.absente_de_notion
                          and s.statut_notion is distinct from 'Annulé' and s.debut is not null and not public.suivi_seance_finie(s)),
      -- Contacts professionnels de l'organisme : le nom et l'accès, pas l'adresse.
      'responsables', coalesce((
        select jsonb_agg(jsonb_build_object('nom', c.nom, 'acces', case when c.acces_coupe then 'coupé' when c.email is null then 'impossible, adresse manquante' else 'ouvert' end) order by c.nom)
        from public.suivi_contacts c where exists (select 1 from public.suivi_seances s where c.id = any (s.contact_ids) and s.organisme_id = o.id and not s.absente_de_notion)), '[]'::jsonb)
    ) order by o.nom)
    from public.suivi_organismes o where exists (select 1 from public.suivi_seances s where s.organisme_id = o.id and not s.absente_de_notion)), '[]'::jsonb);
end $$;

create or replace function public.admin_ia_formateurs()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_ia_exiger();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'nom', f.nom, 'rappels', f.rappels,
      'compte', case when c.id is null then case when exists (select 1 from public.formateurs_invitations i where i.email = f.email) then 'invité, pas encore connecté' else 'aucun' end
                     when c.actif then 'actif' else 'désactivé' end,
      'seances_a_venir', (select count(*) from public.suivi_seances s where f.id = any (s.formateur_ids) and not s.absente_de_notion
                          and s.statut_notion is distinct from 'Annulé' and s.debut is not null and not public.suivi_seance_finie(s))
    ) order by f.nom)
    from public.suivi_formateurs f left join public.formateurs c on lower(btrim(c.email)) = f.email
    where not f.absent_de_notion), '[]'::jsonb);
end $$;

-- p_recherche : mots du titre, du parcours, de l'organisme ou du lieu. p_du, p_au : jours, à Bruxelles.
create or replace function public.admin_ia_formations(p_recherche text default null, p_du date default null, p_au date default null, p_a_completer boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_mots text[] := array(select m from regexp_split_to_table(lower(public.suivi_texte_net(left(p_recherche, 200))), ' ') m where m <> '');
  v_du   date := coalesce(p_du, public.suivi_aujourdhui());
  r      jsonb;
begin
  perform public.admin_ia_exiger();
  with x as (
    select s, q.titre as parcours, o.nom as organisme, o.inscriptions, o.emails_participants, o.participants_ia
    from public.suivi_seances s
    left join public.suivi_sequences q on q.id = s.sequence_id
    left join public.suivi_organismes o on o.id = s.organisme_id
    where not s.absente_de_notion
      -- Une séance sans date reste visible tant qu'on ne filtre pas sur une période.
      and case when s.debut is null then p_du is null and p_au is null
               else (s.debut at time zone 'Europe/Brussels')::date between v_du and coalesce(p_au, 'infinity'::date) end
      and not exists (select 1 from unnest(v_mots) m
                      where position(m in lower(concat_ws(' ', s.titre, q.titre, o.nom, case when not public.suivi_en_ligne(s) then s.lieu end))) = 0)
      and (not coalesce(p_a_completer, false) or (s.statut_notion <> 'Annulé' and cardinality(public.suivi_alertes(s)) > 0))
  )
  select jsonb_build_object('nombre', (select count(*) from x), 'seances', coalesce((
    select jsonb_agg(jsonb_build_object(
      'seance_id', (y.s).id, 'titre', (y.s).titre, 'parcours', y.parcours, 'organisme', y.organisme,
      'statut', case when (y.s).statut_notion = 'Annulé' then 'annulée' when public.suivi_statut_confirme((y.s).statut_notion) then 'confirmée' else 'pré-réservation' end,
      'debut', public.admin_ia_date((y.s).debut), 'fin', public.admin_ia_date((y.s).fin), 'horaire_a_confirmer', (y.s).horaire_a_confirmer,
      -- Jamais de lien de réunion.
      'lieu', case when public.suivi_en_ligne(y.s) then 'En ligne' else (y.s).lieu end,
      'a_completer', to_jsonb(public.suivi_alertes(y.s)),
      'responsables', coalesce((select jsonb_agg(c.nom order by c.nom) from public.suivi_contacts c where c.id = any ((y.s).contact_ids)), '[]'::jsonb),
      'formateurs', coalesce((select jsonb_agg(f.nom order by f.nom) from public.suivi_formateurs f where f.id = any ((y.s).formateur_ids)), '[]'::jsonb),
      'places', coalesce(nullif((y.s).participants_prevus, 0), 15), 'places_par_defaut', coalesce((y.s).participants_prevus, 0) = 0
    ) || case when y.inscriptions then jsonb_build_object(
      'inscrits', (select count(*) from public.suivi_inscriptions n join public.suivi_inscrits i on i.id = n.inscrit_id where n.seance_id = (y.s).id and i.organisme_id = (y.s).organisme_id),
      'liste_complete', exists (select 1 from public.suivi_listes_completes l where l.seance_id = (y.s).id),
      'participants_accessibles_ia', y.participants_ia)
      else jsonb_build_object('inscriptions', 'pas gérées dans REVOLia Live') end
      order by (y.s).debut nulls last, (y.s).titre)
    from (select * from x order by (x.s).debut nulls last, (x.s).titre limit 60) y), '[]'::jsonb)) into r;
  return r;
end $$;

-- La liste d'UNE formation. Adresses seulement sur demande. Chaque lecture est notée, 20 par heure au plus.
create or replace function public.admin_ia_participants(p_seance uuid, p_avec_emails boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  a public.admin_ia_applications;
  f record;
  e jsonb;
begin
  a := public.admin_ia_exiger();
  f := public.admin_ia_formation(p_seance);
  perform pg_advisory_xact_lock(hashtextextended('admin_ia:' || a.compte_id::text, 0));
  if (select count(*) from public.admin_ia_journal j where j.compte_id = a.compte_id and j.action = 'lecture' and j.le > now() - interval '1 hour') >= 20 then
    raise exception 'Trop de listes lues en une heure (20 maximum). Réessaie plus tard, ou ouvre les listes dans REVOLia Live.' using errcode = '22023';
  end if;
  e := public.suivi_participants_etat((f.organisme).id, f.seances, 'admin');
  perform public.admin_ia_noter(a, 'lecture', (f.organisme).id, p_seance,
    jsonb_build_object('nombre', jsonb_array_length(e->'inscrits'), 'avec_emails', coalesce(p_avec_emails, false)));
  return jsonb_build_object(
    'formation', public.admin_ia_presenter(f.organisme, f.seances),
    'places', coalesce((e->>'places')::int, 15), 'liste_complete', jsonb_typeof(e->'complete') = 'object',
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'participant_id', i->>'id', 'prenom', i->>'prenom', 'nom', i->>'nom',
        'jours', jsonb_array_length(i->'seances'),
        'adresse', case when i->>'email' is null then 'manquante' when e->'injoignables' ? (i->>'id') then 'ne marche pas' else 'indiquée' end)
        || case when coalesce(p_avec_emails, false) then jsonb_build_object('email', i->>'email') else '{}'::jsonb end order by n)
      from jsonb_array_elements(e->'inscrits') with ordinality t(i, n)), '[]'::jsonb));
end $$;

-- Titre, organisme et jours, à l'heure belge.
create or replace function public.admin_ia_presenter(o public.suivi_organismes, p_seances uuid[])
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('titre', p->>'titre', 'organisme', o.nom, 'jours', (
    select jsonb_agg(jsonb_build_object('titre', s.titre, 'debut', public.admin_ia_date(s.debut), 'terminee', public.suivi_seance_finie(s)) order by s.debut nulls last, s.id)
    from public.suivi_seances s where s.id = any (p_seances)))
  from public.suivi_formation_publique(o.id, p_seances) p
$$;

-- -----------------------------------------------------------------------------
-- 6. Côté connecteur : aperçu, puis enregistrement
-- -----------------------------------------------------------------------------
-- L'ajout est joué pour de vrai avec les règles de la grille, puis annulé : l'aperçu dit exactement ce qui se passera.
create or replace function public.admin_ia_preparer(p_action text, p_seance uuid, p_donnees jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  a         public.admin_ia_applications;
  f         record;
  l         jsonb;
  p         record;
  v_i       public.suivi_inscrits;
  v_fait    jsonb;
  v_etat    text;
  v_remarque text;
  v_lignes  jsonb := '[]'::jsonb;
  v_erreurs int := 0;
  v_nouveaux int := 0;
  v_emails  int := 0;
  v_total   int;
  v_places  int;
  v_donnees jsonb;
  v_resume  text;
  v_titre   text;
  v_debut   timestamptz;
  v_apercu  uuid;
  r         jsonb;
begin
  a := public.admin_ia_exiger();
  if p_action is null or p_action not in ('ajouter', 'corriger', 'complete') then
    raise exception 'Action inconnue.' using errcode = '22023';
  end if;
  f := public.admin_ia_formation(p_seance);
  if not exists (select 1 from public.suivi_seances s where s.id = any (f.seances) and not public.suivi_seance_finie(s)) then
    raise exception 'Cette formation est terminée. Corrige sa liste dans REVOLia Live.' using errcode = '22023';
  end if;
  r := public.admin_ia_presenter(f.organisme, f.seances);
  select min(s.debut) into v_debut from public.suivi_seances s where s.id = any (f.seances) and not public.suivi_seance_finie(s);
  v_titre := '« ' || (r->>'titre') || ' » (' || (f.organisme).nom || coalesce(', ' || to_char(v_debut at time zone 'Europe/Brussels', 'DD/MM/YYYY'), '') || ')';
  select coalesce(max(s.participants_prevus) filter (where s.participants_prevus > 0), 15) into v_places from public.suivi_seances s where s.id = any (f.seances);
  r := jsonb_build_object('formation', r);

  if p_action <> 'complete' and (f.organisme).emails_participants = 'automatique' then
    raise exception 'Les emails aux participants de « % » partent seuls : l''ajout ou la correction doit se faire dans la fiche de la séance, dans REVOLia Live.', (f.organisme).nom using errcode = '42501';
  end if;

  if p_action = 'ajouter' then
    if jsonb_typeof(p_donnees->'personnes') is distinct from 'array' or jsonb_array_length(p_donnees->'personnes') not between 1 and 300 then
      raise exception 'Donne entre 1 et 300 personnes, avec prénom et nom.' using errcode = '22023';
    end if;
    begin
      for l in select * from jsonb_array_elements(p_donnees->'personnes') loop
        v_remarque := null;
        begin
          p := public.suivi_personne_nette(l);
          if p.email is null then v_remarque := 'sans adresse email';
          elsif exists (select 1 from public.suivi_inscrits i where i.organisme_id = (f.organisme).id and i.email = p.email
                        and public.suivi_cle_personne(i.prenom, i.nom) <> public.suivi_cle_personne(p.prenom, p.nom)) then
            v_remarque := 'adresse déjà utilisée par une autre personne'; end if;
          if exists (select 1 from public.suivi_inscrits i join public.suivi_inscriptions n on n.inscrit_id = i.id and n.seance_id = any (f.seances)
                     where i.organisme_id = (f.organisme).id and public.suivi_cle_personne(i.prenom, i.nom) = public.suivi_cle_personne(p.prenom, p.nom)
                       and i.email is not null and p.email is not null and i.email <> p.email) then
            v_remarque := 'une personne du même nom est déjà inscrite avec une autre adresse'; end if;
          v_fait := public.suivi_participants_agir((f.organisme).id, f.seances, 'admin', '', 'ajouter', jsonb_build_object('personnes', jsonb_build_array(l)))->'fait';
          v_etat := case when (v_fait->>'ajoutes')::int > 0 then 'à ajouter' when (v_fait->>'emails')::int > 0 then 'déjà inscrite, adresse complétée' else 'déjà inscrite' end;
          v_nouveaux := v_nouveaux + (v_fait->>'ajoutes')::int;
          v_emails := v_emails + (v_fait->>'emails')::int;
          v_lignes := v_lignes || jsonb_build_object('prenom', p.prenom, 'nom', p.nom, 'email', p.email, 'etat', v_etat, 'remarque', v_remarque);
        exception when sqlstate '22023' then
          v_erreurs := v_erreurs + 1;
          v_lignes := v_lignes || jsonb_build_object('prenom', left(l->>'prenom', 80), 'nom', left(l->>'nom', 80), 'etat', 'à corriger', 'remarque', sqlerrm);
        end;
      end loop;
      select count(distinct n.inscrit_id) into v_total from public.suivi_inscriptions n where n.seance_id = any (f.seances);
      raise exception 'aperçu' using errcode = 'IA001';  -- annule l'essai ; les variables, elles, restent
    exception when sqlstate 'IA001' then null;
    end;
    r := r || jsonb_build_object('personnes', v_lignes, 'a_ajouter', v_nouveaux, 'adresses_completees', v_emails, 'a_corriger', v_erreurs,
      'inscrits_apres', v_total, 'places', v_places, 'places_depassees', greatest(v_total - v_places, 0),
      'emails', case (f.organisme).emails_participants when 'a_valider' then 'Un email d''inscription sera préparé pour ces personnes. Il attendra ta validation dans REVOLia Live.' else 'Aucun email ne partira.' end);
    if v_erreurs > 0 then
      return r || jsonb_build_object('apercu_id', null, 'suite', 'Rien ne peut être enregistré : corrige les lignes signalées, ou retire-les avec l''accord de la personne, puis refais l''aperçu.');
    end if;
    if v_nouveaux + v_emails = 0 then
      return r || jsonb_build_object('apercu_id', null, 'suite', 'Rien à enregistrer : tout le monde est déjà sur la liste.');
    end if;
    v_donnees := jsonb_build_object('personnes', (select jsonb_agg(jsonb_build_object('prenom', x->>'prenom', 'nom', x->>'nom', 'email', x->>'email')) from jsonb_array_elements(v_lignes) x));
    v_resume := concat_ws(' et ', case when v_nouveaux > 0 then 'ajouter ' || v_nouveaux || case when v_nouveaux > 1 then ' personnes' else ' personne' end end,
      case when v_emails > 0 then 'compléter ' || v_emails || case when v_emails > 1 then ' adresses' else ' adresse' end end) || ' : ' || v_titre;

  elsif p_action = 'corriger' then
    select i.* into v_i from public.suivi_inscrits i
    where i.id::text = p_donnees->>'participant_id' and i.organisme_id = (f.organisme).id
      and exists (select 1 from public.suivi_inscriptions n where n.inscrit_id = i.id and n.seance_id = any (f.seances));
    if v_i.id is null then raise exception 'Cette personne n''est pas sur la liste de cette formation. Relis la liste avec lire_participants.' using errcode = 'P0002'; end if;
    -- Un champ absent garde sa valeur : l'IA ne voit pas toujours l'adresse, elle ne doit pas pouvoir l'effacer sans le savoir.
    l := jsonb_build_object('id', v_i.id, 'prenom', coalesce(nullif(p_donnees->>'prenom', ''), v_i.prenom), 'nom', coalesce(nullif(p_donnees->>'nom', ''), v_i.nom),
                            'email', coalesce(nullif(p_donnees->>'email', ''), v_i.email));
    p := public.suivi_personne_nette(l);
    if (p.prenom, p.nom) = (v_i.prenom, v_i.nom) and p.email is not distinct from v_i.email then
      return r || jsonb_build_object('apercu_id', null, 'suite', 'Rien à corriger : la fiche contient déjà ces informations.');
    end if;
    v_donnees := jsonb_build_object('id', v_i.id, 'prenom', p.prenom, 'nom', p.nom, 'email', p.email,
      'avant', md5(concat_ws('|', v_i.prenom, v_i.nom, coalesce(v_i.email, ''))));
    r := r || jsonb_build_object(
      'avant', jsonb_build_object('prenom', v_i.prenom, 'nom', v_i.nom), 'apres', jsonb_build_object('prenom', p.prenom, 'nom', p.nom),
      'adresse', case when p.email is not distinct from v_i.email then 'inchangée' when v_i.email is null then 'ajoutée : ' || p.email else 'remplacée par ' || p.email end,
      'remarque', case when v_i.email is not null and p.email is distinct from v_i.email
        then 'Une nouvelle adresse vaut nouvelle inscription : l''ancienne adresse n''ouvre plus cette formation.' end,
      'emails', case when p.email is not distinct from v_i.email or (f.organisme).emails_participants = 'jamais' then 'Aucun email ne partira.'
        else 'Un email d''inscription pourra être préparé pour la nouvelle adresse. Il attendra ta validation dans REVOLia Live.' end);
    v_resume := 'corriger la fiche de ' || v_i.prenom || ' ' || v_i.nom || ' : ' || v_titre;

  else
    v_donnees := jsonb_build_object('valeur', coalesce((p_donnees->>'complete')::boolean, true));
    if exists (select 1 from public.suivi_listes_completes c where c.seance_id = any (f.seances)) = (v_donnees->>'valeur')::boolean then
      return r || jsonb_build_object('apercu_id', null, 'suite', 'Rien à changer : la liste est déjà dans cet état.');
    end if;
    select count(distinct n.inscrit_id) into v_total from public.suivi_inscriptions n where n.seance_id = any (f.seances);
    r := r || jsonb_build_object('inscrits', v_total, 'places', v_places, 'effet', case when (v_donnees->>'valeur')::boolean
      then 'Le lien d''inscription se ferme, et le rappel à l''organisme ne réclame plus la liste.' else 'La liste redevient ouverte.' end);
    v_resume := case when (v_donnees->>'valeur')::boolean then 'déclarer la liste complète : ' else 'rouvrir la liste : ' end || v_titre;
  end if;

  v_resume := upper(left(v_resume, 1)) || substr(v_resume, 2);
  delete from public.admin_ia_apercus x where x.expire_le < now() or (x.client_id = a.client_id and x.compte_id = a.compte_id and x.seance_id = p_seance);
  insert into public.admin_ia_apercus (client_id, compte_id, action, organisme_id, seance_id, donnees, resume, etat)
  values (a.client_id, a.compte_id, p_action, (f.organisme).id, p_seance, v_donnees, v_resume, f.etat) returning id into v_apercu;
  return r || jsonb_build_object('apercu_id', v_apercu, 'resume', v_resume,
    'suite', 'RIEN n''est encore enregistré. Montre cet aperçu à la personne et attends son accord explicite avant enregistrer_apercu. Valable 15 minutes, une seule fois.');
end $$;

create or replace function public.admin_ia_appliquer(p_apercu uuid, p_resume text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  a      public.admin_ia_applications;
  v      public.admin_ia_apercus;
  f      record;
  e      jsonb;
  v_par  text;
  v_fait jsonb;
begin
  a := public.admin_ia_exiger();
  -- Pris une seule fois : un second appel ne trouve plus rien.
  delete from public.admin_ia_apercus x
  where x.id = p_apercu and x.client_id = a.client_id and x.compte_id = a.compte_id and x.expire_le > now() returning x.* into v;
  if v.id is null then
    raise exception 'Cet aperçu n''existe plus : il a déjà servi, il a expiré ou il a été remplacé. Refais un aperçu.' using errcode = 'P0002';
  end if;
  -- La phrase montrée à la personne au moment d'autoriser doit être celle de l'aperçu.
  if lower(public.suivi_texte_net(p_resume)) is distinct from lower(public.suivi_texte_net(v.resume)) then
    raise exception 'Le résumé ne correspond pas à l''aperçu. Recopie exactement le champ « resume ».' using errcode = '22023';
  end if;
  f := public.admin_ia_formation(v.seance_id);
  if f.etat <> v.etat or (f.organisme).id <> v.organisme_id then
    raise exception 'La formation ou ses réglages ont changé depuis l''aperçu. Refais un aperçu.' using errcode = '22023';
  end if;
  if v.action = 'corriger' and not exists (
    select 1 from public.suivi_inscrits i where i.id = (v.donnees->>'id')::uuid and md5(concat_ws('|', i.prenom, i.nom, coalesce(i.email, ''))) = v.donnees->>'avant') then
    raise exception 'Cette fiche a changé depuis l''aperçu. Refais un aperçu.' using errcode = '22023';
  end if;
  select coalesce(nullif(btrim(c.nom), ''), c.email) || ' (avec ' || coalesce(nullif(a.nom, ''), 'une application') || ')' into v_par from public.formateurs c where c.id = a.compte_id;
  e := public.suivi_participants_agir(v.organisme_id, f.seances, 'admin', v_par, v.action, v.donnees - 'avant');
  v_fait := case v.action when 'ajouter' then e->'fait' when 'complete' then v.donnees else '{}'::jsonb end;
  perform public.admin_ia_noter(a, v.action, v.organisme_id, v.seance_id, v_fait);
  return jsonb_build_object('enregistre', true, 'resume', v.resume, 'resultat', v_fait, 'inscrits', jsonb_array_length(e->'inscrits'));
end $$;

-- -----------------------------------------------------------------------------
-- 7. Droits et nettoyage
-- -----------------------------------------------------------------------------
create or replace function public.admin_ia_purger()
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.admin_ia_apercus where expire_le < now();
  delete from public.admin_ia_journal where le < now() - interval '12 months';
$$;
select cron.schedule('revolia-live-admin-ia-purge', '3 4 * * *', 'select public.admin_ia_purger()');

revoke execute on function public.admin_ia_exiger(), public.admin_ia_date(timestamptz), public.admin_ia_purger(), public.admin_ia_formation(uuid),
  public.admin_ia_noter(public.admin_ia_applications, text, uuid, uuid, jsonb), public.admin_ia_presenter(public.suivi_organismes, uuid[])
  from public, anon, authenticated;
revoke execute on function public.admin_ia_etat(), public.admin_ia_regler_application(text, text, boolean), public.admin_ia_historique(),
  public.suivi_admin_regler_participants_ia(uuid, boolean), public.admin_ia_verifier(), public.admin_ia_organismes(), public.admin_ia_formateurs(),
  public.admin_ia_formations(text, date, date, boolean), public.admin_ia_participants(uuid, boolean),
  public.admin_ia_preparer(text, uuid, jsonb), public.admin_ia_appliquer(uuid, text) from public, anon;
grant execute on function public.admin_ia_etat(), public.admin_ia_regler_application(text, text, boolean), public.admin_ia_historique(),
  public.suivi_admin_regler_participants_ia(uuid, boolean), public.admin_ia_verifier(), public.admin_ia_organismes(), public.admin_ia_formateurs(),
  public.admin_ia_formations(text, date, date, boolean), public.admin_ia_participants(uuid, boolean),
  public.admin_ia_preparer(text, uuid, jsonb), public.admin_ia_appliquer(uuid, text) to authenticated;
