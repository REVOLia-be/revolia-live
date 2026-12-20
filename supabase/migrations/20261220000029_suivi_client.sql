-- =============================================================================
-- REVOLia Live — Suivi client (jalon 1) : voir docs/SPEC-SUIVI-CLIENT.md
-- =============================================================================
-- La base Notion « Commandes » reste l'endroit où JF encode. Une fonction Edge
-- (`synchro-notion`) en lit une copie toutes les 15 minutes et la confie à
-- `suivi_importer` (service_role uniquement), qui tient le journal des changements.
-- L'organisme voit ses séances confirmées sur une page ouverte par un lien secret
-- (`suivi_par_jeton`, sans connexion). Tout le reste est réservé à l'administration.
-- Conservation : 5 ans après la dernière séance (indépendant de la purge des quiz).
-- Aucune donnée client dans ce fichier : le dépôt est public.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.suivi_organismes (
  id           uuid primary key default gen_random_uuid(),
  notion_id    text not null unique,
  nom          text not null default '',
  -- false : l'interlocuteur n'a ni page ni email (l'organisme gère tout lui-même) ;
  -- les séances restent visibles pour l'administration.
  suivi_client boolean not null default true,
  -- Emails (jalon 2) : 'automatique', 'a_valider' (une liste « À envoyer ») ou 'jamais'.
  mode_email   text not null default 'a_valider' check (mode_email in ('automatique', 'a_valider', 'jamais')),
  cree_le      timestamptz not null default now(),
  maj_le       timestamptz not null default now()
);

create table public.suivi_contacts (
  id         uuid primary key default gen_random_uuid(),
  notion_id  text not null unique,
  nom        text not null default '',
  email      text check (email is null or char_length(email) <= 254),
  maj_le     timestamptz not null default now()
);

create table public.suivi_sequences (
  id         uuid primary key default gen_random_uuid(),
  notion_id  text not null unique,
  titre      text not null default '',
  maj_le     timestamptz not null default now()
);

-- Une ligne de « Commandes » = une séance (une journée ou demi-journée).
create table public.suivi_seances (
  id                   uuid primary key default gen_random_uuid(),
  notion_id            text not null unique,
  organisme_id         uuid references public.suivi_organismes (id) on delete set null,
  sequence_id          uuid references public.suivi_sequences (id) on delete set null,
  contact_id           uuid references public.suivi_contacts (id) on delete set null,
  titre                text not null default '',
  statut_notion        text not null default '',
  debut                timestamptz,
  fin                  timestamptz,
  -- Vrai quand l'heure n'est pas connue (date seule dans Notion, sans heure de début).
  horaire_a_confirmer  boolean not null default true,
  lieu                 text,
  modalite             text check (modalite is null or modalite in ('presentiel', 'en_ligne')),
  participants_prevus  int check (participants_prevus is null or participants_prevus between 0 and 10000),
  numero_po            text,
  inscriptions_par     text check (inscriptions_par is null or inscriptions_par in ('client', 'revolia')),
  participants_remplis boolean not null default false,
  -- Plusieurs organismes reliés dans Notion : on n'en choisit aucun, l'administration vérifie.
  organisme_ambigu     boolean not null default false,
  -- A été au moins une fois confirmée : seule une séance confirmée apparaît chez le client,
  -- et une annulation n'y est montrée que si la séance avait été confirmée.
  deja_confirmee       boolean not null default false,
  -- Plus présente dans Notion (supprimée, archivée) lors de la dernière copie complète.
  absente_de_notion    boolean not null default false,
  notion_modifie_le    timestamptz,
  vue_le               timestamptz not null default now(),
  cree_le              timestamptz not null default now(),
  maj_le               timestamptz not null default now()
);
create index on public.suivi_seances (organisme_id, debut);
create index on public.suivi_seances (sequence_id);

-- Lien secret de la page de suivi d'un organisme (un seul actif à la fois).
create table public.suivi_liens (
  id                uuid primary key default gen_random_uuid(),
  organisme_id      uuid not null references public.suivi_organismes (id) on delete cascade,
  jeton             uuid not null unique default gen_random_uuid(),
  cree_le           timestamptz not null default now(),
  revoque_le        timestamptz,
  derniere_visite_le timestamptz
);
create unique index suivi_liens_un_actif on public.suivi_liens (organisme_id) where revoque_le is null;

-- Tout ce qui arrive à une séance (base des emails du jalon 2 et de l'historique).
create table public.suivi_journal (
  id           bigint generated always as identity primary key,
  seance_id    uuid references public.suivi_seances (id) on delete cascade,
  organisme_id uuid references public.suivi_organismes (id) on delete cascade,
  type         text not null check (type in ('confirmee', 'modifiee', 'annulee', 'lien_cree', 'lien_revoque')),
  details      jsonb not null default '{}'::jsonb,
  cree_le      timestamptz not null default now()
);
create index on public.suivi_journal (seance_id);
create index on public.suivi_journal (organisme_id, cree_le desc);

-- Chaque copie depuis Notion (pour afficher « dernière synchronisation » et les erreurs).
create table public.suivi_synchros (
  id          bigint generated always as identity primary key,
  commence_le timestamptz not null default now(),
  termine_le  timestamptz,
  reussie     boolean,
  nb_lignes   int,
  message     text
);

-- Pont pour l'unification : une session de quiz pourra pointer vers sa séance.
alter table public.sessions
  add column seance_id uuid references public.suivi_seances (id) on delete set null;

-- Row Level Security : aucune lecture ni écriture directe. Tout passe par les fonctions ci-dessous.
alter table public.suivi_organismes enable row level security;
alter table public.suivi_contacts   enable row level security;
alter table public.suivi_sequences  enable row level security;
alter table public.suivi_seances    enable row level security;
alter table public.suivi_liens      enable row level security;
alter table public.suivi_journal    enable row level security;
alter table public.suivi_synchros   enable row level security;
revoke all on public.suivi_organismes, public.suivi_contacts, public.suivi_sequences, public.suivi_seances,
  public.suivi_liens, public.suivi_journal, public.suivi_synchros from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Règles communes
-- -----------------------------------------------------------------------------
-- Statuts Notion qui valent « confirmée » pour le client (la facturation ne se voit jamais).
create or replace function public.suivi_statut_confirme(p_statut text)
returns boolean language sql immutable set search_path = '' as $$
  select p_statut in ('Confirmé', 'Facturé', 'Payé')
$$;

-- Ce que voit le client : 'confirmee', 'realisee', 'annulee', ou null (invisible).
create or replace function public.suivi_statut_client(s public.suivi_seances)
returns text language sql stable set search_path = '' as $$
  select case
    when s.absente_de_notion then null
    when public.suivi_statut_confirme(s.statut_notion) then
      case when coalesce(s.fin, s.debut + interval '4 hours', s.debut) < now() then 'realisee' else 'confirmee' end
    when s.statut_notion = 'Annulé' and s.deja_confirmee then 'annulee'
    else null
  end
$$;

-- Ce qu'il manque avant de pouvoir prévenir le client (affiché dans la console).
create or replace function public.suivi_alertes(s public.suivi_seances)
returns text[] language plpgsql stable set search_path = '' as $$
declare
  a text[] := '{}';
  email text;
begin
  if s.organisme_id is null then
    a := a || (case when s.organisme_ambigu then 'organisme_a_verifier' else 'organisme_manquant' end);
  end if;
  select c.email into email from public.suivi_contacts c where c.id = s.contact_id;
  if email is null or btrim(email) = '' then a := a || 'contact_manquant'::text; end if;
  if s.debut is null then a := a || 'date_manquante'::text;
  elsif s.horaire_a_confirmer then a := a || 'horaire_manquant'::text; end if;
  if coalesce(s.modalite, '') <> 'en_ligne'
     and (s.lieu is null or btrim(s.lieu) = '' or s.lieu ilike '%confirmer%') then
    a := a || 'lieu_a_confirmer'::text;
  end if;
  return a;
end $$;

-- -----------------------------------------------------------------------------
-- Import depuis Notion (service_role uniquement : fonction Edge synchro-notion)
-- -----------------------------------------------------------------------------
-- p_donnees = {
--   "complet": true,                -- la liste contient toutes les lignes de la fenêtre lue
--   "depuis": "2026-11-20",         -- début de la fenêtre lue (date)
--   "organismes": [{"notion_id","nom"}], "contacts": [{"notion_id","nom","email"}],
--   "sequences": [{"notion_id","titre"}],
--   "seances": [{"notion_id","titre","statut","jour","debut","fin","heure_debut","heure_fin",
--                "lieu","modalite","participants_prevus","numero_po","inscriptions_par",
--                "participants_remplis","organismes":[notion_id…],"contact","sequence","modifie_le"}]
-- }
-- `debut`/`fin` : horodatages ISO quand Notion porte l'heure ; sinon `jour` (AAAA-MM-JJ) +
-- `heure_debut`/`heure_fin` (HH:MM, heure belge) ou rien.
create or replace function public.suivi_importer(p_donnees jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  synchro_id bigint;
  l          jsonb;
  ancien     public.suivi_seances;
  nouveau    public.suivi_seances;
  v_debut    timestamptz;
  v_fin      timestamptz;
  v_horaire  boolean;
  v_jour     date;
  v_orgs     text[];
  v_org      uuid;
  v_contact  uuid;
  v_sequence uuid;
  v_vus      text[] := '{}';
  nb         int := 0;
  nb_nouv    int := 0;
  nb_ignor   int := 0;
  aujourdhui date := (now() at time zone 'Europe/Brussels')::date;
  maintenant timestamptz := now();
begin
  insert into public.suivi_synchros default values returning id into synchro_id;

  -- Organismes, contacts, séquences : on ne garde que le nom / l'email (rien d'autre ne sort de Notion).
  insert into public.suivi_organismes (notion_id, nom)
  select x->>'notion_id', left(coalesce(x->>'nom', ''), 200)
  from jsonb_array_elements(coalesce(p_donnees->'organismes', '[]')) x
  where coalesce(x->>'notion_id', '') <> ''
  on conflict (notion_id) do update set nom = excluded.nom, maj_le = now()
    where public.suivi_organismes.nom is distinct from excluded.nom;

  insert into public.suivi_contacts (notion_id, nom, email)
  select x->>'notion_id', left(coalesce(x->>'nom', ''), 200),
         nullif(lower(btrim(left(coalesce(x->>'email', ''), 254))), '')
  from jsonb_array_elements(coalesce(p_donnees->'contacts', '[]')) x
  where coalesce(x->>'notion_id', '') <> ''
  on conflict (notion_id) do update set nom = excluded.nom, email = excluded.email, maj_le = now()
    where (public.suivi_contacts.nom, public.suivi_contacts.email) is distinct from (excluded.nom, excluded.email);

  insert into public.suivi_sequences (notion_id, titre)
  select x->>'notion_id', left(coalesce(x->>'titre', ''), 300)
  from jsonb_array_elements(coalesce(p_donnees->'sequences', '[]')) x
  where coalesce(x->>'notion_id', '') <> ''
  on conflict (notion_id) do update set titre = excluded.titre, maj_le = now()
    where public.suivi_sequences.titre is distinct from excluded.titre;

  for l in select * from jsonb_array_elements(coalesce(p_donnees->'seances', '[]')) loop
    continue when coalesce(l->>'notion_id', '') = '';
    v_vus := v_vus || (l->>'notion_id');

    -- Dates : horodatage complet, ou jour + heures belges, ou jour seul.
    v_debut := null; v_fin := null; v_horaire := true; v_jour := null;
    begin
      if coalesce(l->>'debut', '') <> '' then
        v_debut := (l->>'debut')::timestamptz;
        v_fin := nullif(l->>'fin', '')::timestamptz;
        v_horaire := false;
        v_jour := (v_debut at time zone 'Europe/Brussels')::date;
      elsif coalesce(l->>'jour', '') <> '' then
        v_jour := (l->>'jour')::date;
        if coalesce(l->>'heure_debut', '') ~ '^\d{1,2}:\d{2}$' then
          v_debut := (v_jour + (l->>'heure_debut')::time) at time zone 'Europe/Brussels';
          v_horaire := false;
          if coalesce(l->>'heure_fin', '') ~ '^\d{1,2}:\d{2}$' then
            v_fin := (v_jour + (l->>'heure_fin')::time) at time zone 'Europe/Brussels';
          end if;
        else
          v_debut := v_jour::timestamp at time zone 'Europe/Brussels';
        end if;
      end if;
    exception when others then
      v_debut := null; v_fin := null; v_horaire := true; v_jour := null;
    end;

    select * into ancien from public.suivi_seances where notion_id = l->>'notion_id';
    -- Le passé n'est pas importé : une séance inconnue dont la date est déjà passée est ignorée.
    if not found and (v_jour is null or v_jour < aujourdhui) then
      nb_ignor := nb_ignor + 1;
      continue;
    end if;

    select array_agg(x) into v_orgs from jsonb_array_elements_text(coalesce(l->'organismes', '[]')) x;
    v_org := null;
    if coalesce(array_length(v_orgs, 1), 0) = 1 then
      select id into v_org from public.suivi_organismes where notion_id = v_orgs[1];
    end if;
    select id into v_contact from public.suivi_contacts where notion_id = l->>'contact';
    if not found then v_contact := null; end if;
    select id into v_sequence from public.suivi_sequences where notion_id = l->>'sequence';
    if not found then v_sequence := null; end if;

    insert into public.suivi_seances as s (
      notion_id, organisme_id, sequence_id, contact_id, titre, statut_notion, debut, fin, horaire_a_confirmer,
      lieu, modalite, participants_prevus, numero_po, inscriptions_par, participants_remplis,
      organisme_ambigu, deja_confirmee, absente_de_notion, notion_modifie_le, vue_le, maj_le)
    values (
      l->>'notion_id', v_org, v_sequence, v_contact,
      left(coalesce(l->>'titre', ''), 300), left(coalesce(l->>'statut', ''), 80),
      v_debut, v_fin, v_horaire,
      nullif(left(btrim(coalesce(l->>'lieu', '')), 300), ''),
      case when l->>'modalite' in ('presentiel', 'en_ligne') then l->>'modalite' end,
      case when coalesce(l->>'participants_prevus', '') ~ '^\d{1,5}$' then (l->>'participants_prevus')::int end,
      nullif(left(btrim(coalesce(l->>'numero_po', '')), 60), ''),
      case when l->>'inscriptions_par' in ('client', 'revolia') then l->>'inscriptions_par' end,
      coalesce((l->>'participants_remplis')::boolean, false),
      coalesce(array_length(v_orgs, 1), 0) > 1,
      public.suivi_statut_confirme(coalesce(l->>'statut', '')),
      false,
      nullif(l->>'modifie_le', '')::timestamptz, maintenant, maintenant)
    on conflict (notion_id) do update set
      organisme_id = excluded.organisme_id, sequence_id = excluded.sequence_id, contact_id = excluded.contact_id,
      titre = excluded.titre, statut_notion = excluded.statut_notion, debut = excluded.debut, fin = excluded.fin,
      horaire_a_confirmer = excluded.horaire_a_confirmer, lieu = excluded.lieu, modalite = excluded.modalite,
      participants_prevus = excluded.participants_prevus, numero_po = excluded.numero_po,
      inscriptions_par = excluded.inscriptions_par, participants_remplis = excluded.participants_remplis,
      organisme_ambigu = excluded.organisme_ambigu,
      deja_confirmee = s.deja_confirmee or excluded.deja_confirmee,
      absente_de_notion = false, notion_modifie_le = excluded.notion_modifie_le,
      vue_le = excluded.vue_le, maj_le = excluded.maj_le
    returning * into nouveau;

    nb := nb + 1;
    if ancien.id is null then nb_nouv := nb_nouv + 1; end if;

    -- Journal : ce que le client doit apprendre (sert aux emails du jalon 2).
    if public.suivi_statut_confirme(nouveau.statut_notion)
       and (ancien.id is null or not public.suivi_statut_confirme(ancien.statut_notion)) then
      insert into public.suivi_journal (seance_id, organisme_id, type, details)
      values (nouveau.id, nouveau.organisme_id, 'confirmee',
              jsonb_build_object('statut', nouveau.statut_notion, 'debut', nouveau.debut, 'lieu', nouveau.lieu));
    elsif nouveau.statut_notion = 'Annulé' and ancien.id is not null and ancien.statut_notion <> 'Annulé'
          and nouveau.deja_confirmee then
      insert into public.suivi_journal (seance_id, organisme_id, type, details)
      values (nouveau.id, nouveau.organisme_id, 'annulee', jsonb_build_object('debut', nouveau.debut));
    elsif ancien.id is not null and public.suivi_statut_confirme(nouveau.statut_notion)
          and public.suivi_statut_confirme(ancien.statut_notion)
          and (ancien.debut, ancien.fin, ancien.lieu, ancien.modalite)
              is distinct from (nouveau.debut, nouveau.fin, nouveau.lieu, nouveau.modalite) then
      insert into public.suivi_journal (seance_id, organisme_id, type, details)
      values (nouveau.id, nouveau.organisme_id, 'modifiee', jsonb_build_object(
        'avant', jsonb_build_object('debut', ancien.debut, 'fin', ancien.fin, 'lieu', ancien.lieu, 'modalite', ancien.modalite),
        'apres', jsonb_build_object('debut', nouveau.debut, 'fin', nouveau.fin, 'lieu', nouveau.lieu, 'modalite', nouveau.modalite)));
    end if;
  end loop;

  -- Copie complète : une séance à venir de la fenêtre qui n'est plus dans Notion est masquée.
  if coalesce((p_donnees->>'complet')::boolean, false) and coalesce(p_donnees->>'depuis', '') <> '' then
    update public.suivi_seances
    set absente_de_notion = true, maj_le = maintenant
    where not absente_de_notion
      and not (notion_id = any (v_vus))
      and debut >= ((p_donnees->>'depuis')::date)::timestamp at time zone 'Europe/Brussels';
  end if;

  update public.suivi_synchros
  set termine_le = now(), reussie = true, nb_lignes = nb,
      message = format('%s séance(s) lue(s), %s nouvelle(s), %s ignorée(s) (passé).', nb, nb_nouv, nb_ignor)
  where id = synchro_id;
  return jsonb_build_object('seances', nb, 'nouvelles', nb_nouv, 'ignorees', nb_ignor);
end $$;

-- La fonction Edge note un échec (Notion injoignable, jeton manquant…) pour la console.
create or replace function public.suivi_noter_echec(p_message text)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.suivi_synchros (termine_le, reussie, nb_lignes, message)
  values (now(), false, 0, left(coalesce(p_message, 'Erreur inconnue.'), 500));
$$;

revoke execute on function public.suivi_importer(jsonb), public.suivi_noter_echec(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.suivi_importer(jsonb), public.suivi_noter_echec(text) to service_role;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Page client (anon + authenticated) : uniquement les séances confirmées.
-- -----------------------------------------------------------------------------
create or replace function public.suivi_par_jeton(p_jeton uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  lien public.suivi_liens;
  org  public.suivi_organismes;
  seances jsonb;
begin
  select * into lien from public.suivi_liens where jeton = p_jeton and revoque_le is null;
  if found then select * into org from public.suivi_organismes where id = lien.organisme_id; end if;
  if lien.id is null or org.id is null or not org.suivi_client then
    raise exception 'Ce lien de suivi n''est plus valide.' using errcode = 'P0002';
  end if;
  update public.suivi_liens set derniere_visite_le = now() where id = lien.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id,
           'titre', s.titre,
           'sequence', sq.titre,
           'sequence_id', s.sequence_id,
           'statut', public.suivi_statut_client(s),
           'debut', s.debut,
           'fin', s.fin,
           'horaire_a_confirmer', s.horaire_a_confirmer,
           -- En ligne : jamais le lien de connexion, seulement « En ligne ».
           'lieu', case when s.modalite = 'en_ligne' then null else s.lieu end,
           'en_ligne', s.modalite = 'en_ligne',
           'participants_prevus', s.participants_prevus,
           'inscriptions_par', s.inscriptions_par,
           'numero_po', s.numero_po
         ) order by s.debut nulls last, s.titre), '[]'::jsonb)
  into seances
  from public.suivi_seances s
  left join public.suivi_sequences sq on sq.id = s.sequence_id
  where s.organisme_id = org.id and public.suivi_statut_client(s) is not null;

  return jsonb_build_object(
    'organisme', org.nom,
    'maintenant', now(),
    'mis_a_jour_le', (select max(termine_le) from public.suivi_synchros where reussie),
    'seances', seances);
end $$;

revoke execute on function public.suivi_par_jeton(uuid) from public;
grant execute on function public.suivi_par_jeton(uuid) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Administration
-- -----------------------------------------------------------------------------
create or replace function public.suivi_exiger_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin() then
    raise exception 'Réservé à l''administration.' using errcode = '42501';
  end if;
end $$;

-- Tableau de la console : organismes, leur lien, leurs séances à venir (tous statuts) et les alertes.
create or replace function public.suivi_admin_tableau()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public.suivi_exiger_admin();
  select jsonb_build_object(
    'derniere_synchro', (select to_jsonb(x) from (
        select commence_le, termine_le, reussie, nb_lignes, message
        from public.suivi_synchros order by id desc limit 1) x),
    'derniere_reussie', (select max(termine_le) from public.suivi_synchros where reussie),
    'organismes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'nom', o.nom,
        'suivi_client', o.suivi_client,
        'mode_email', o.mode_email,
        'jeton', (select l.jeton from public.suivi_liens l where l.organisme_id = o.id and l.revoque_le is null),
        'derniere_visite_le', (select l.derniere_visite_le from public.suivi_liens l where l.organisme_id = o.id and l.revoque_le is null),
        'seances', public.suivi_admin_seances(o.id)
      ) order by (select min(s.debut) from public.suivi_seances s
                  where s.organisme_id = o.id and s.debut >= now() - interval '1 day' and not s.absente_de_notion) nulls last, o.nom)
      from public.suivi_organismes o
      where exists (select 1 from public.suivi_seances s where s.organisme_id = o.id)), '[]'::jsonb),
    -- Séances sans organisme unique : à corriger dans Notion.
    'sans_organisme', public.suivi_admin_seances(null)
  ) into r;
  return r;
end $$;

create or replace function public.suivi_admin_seances(p_organisme uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'notion_id', s.notion_id,
      'titre', s.titre,
      'sequence', sq.titre,
      'sequence_id', s.sequence_id,
      'statut_notion', s.statut_notion,
      'statut_client', public.suivi_statut_client(s),
      'debut', s.debut,
      'fin', s.fin,
      'horaire_a_confirmer', s.horaire_a_confirmer,
      'lieu', s.lieu,
      'en_ligne', s.modalite = 'en_ligne',
      'participants_prevus', s.participants_prevus,
      'inscriptions_par', s.inscriptions_par,
      'numero_po', s.numero_po,
      'contact', case when c.id is null then null else jsonb_build_object('nom', c.nom, 'email', c.email) end,
      'alertes', to_jsonb(public.suivi_alertes(s))
    ) order by s.debut nulls last, s.titre)
    from public.suivi_seances s
    left join public.suivi_sequences sq on sq.id = s.sequence_id
    left join public.suivi_contacts c on c.id = s.contact_id
    where not s.absente_de_notion
      and coalesce(s.fin, s.debut, now()) >= now() - interval '1 day'
      and (case when p_organisme is null then s.organisme_id is null else s.organisme_id = p_organisme end)
  ), '[]'::jsonb);
end $$;

create or replace function public.suivi_admin_regler_organisme(p_organisme uuid, p_suivi_client boolean, p_mode_email text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  if p_mode_email not in ('automatique', 'a_valider', 'jamais') then
    raise exception 'Choix d''envoi des emails inconnu.' using errcode = '22023';
  end if;
  update public.suivi_organismes
  set suivi_client = p_suivi_client,
      -- Pas de suivi pour l'interlocuteur : jamais d'email non plus.
      mode_email = case when p_suivi_client then p_mode_email else 'jamais' end,
      maj_le = now()
  where id = p_organisme;
  if not found then raise exception 'Organisme introuvable.' using errcode = 'P0002'; end if;
end $$;

-- Crée (ou remplace) le lien de suivi d'un organisme ; l'ancien lien cesse de fonctionner.
create or replace function public.suivi_admin_nouveau_lien(p_organisme uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v_jeton uuid;
begin
  perform public.suivi_exiger_admin();
  if not exists (select 1 from public.suivi_organismes where id = p_organisme and suivi_client) then
    raise exception 'Le suivi client est désactivé pour cet organisme.' using errcode = 'P0002';
  end if;
  update public.suivi_liens set revoque_le = now() where organisme_id = p_organisme and revoque_le is null;
  insert into public.suivi_liens (organisme_id) values (p_organisme) returning jeton into v_jeton;
  insert into public.suivi_journal (organisme_id, type) values (p_organisme, 'lien_cree');
  return v_jeton;
end $$;

create or replace function public.suivi_admin_revoquer_lien(p_organisme uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  update public.suivi_liens set revoque_le = now() where organisme_id = p_organisme and revoque_le is null;
  if found then
    insert into public.suivi_journal (organisme_id, type) values (p_organisme, 'lien_revoque');
  end if;
end $$;

revoke execute on function public.suivi_exiger_admin(), public.suivi_admin_tableau(), public.suivi_admin_seances(uuid),
  public.suivi_admin_regler_organisme(uuid, boolean, text), public.suivi_admin_nouveau_lien(uuid),
  public.suivi_admin_revoquer_lien(uuid), public.suivi_statut_client(public.suivi_seances),
  public.suivi_alertes(public.suivi_seances) from public, anon;
grant execute on function public.suivi_admin_tableau(), public.suivi_admin_regler_organisme(uuid, boolean, text),
  public.suivi_admin_nouveau_lien(uuid), public.suivi_admin_revoquer_lien(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- RGPD : conservation 5 ans après la dernière séance
-- -----------------------------------------------------------------------------
create or replace function public.suivi_purger()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare nb_seances int; nb_contacts int; nb_synchros int;
begin
  delete from public.suivi_seances
  where coalesce(fin, debut, cree_le) < now() - interval '5 years';
  get diagnostics nb_seances = row_count;
  -- Un contact qui n'est plus relié à aucune séance n'a plus rien à faire ici.
  delete from public.suivi_contacts c
  where not exists (select 1 from public.suivi_seances s where s.contact_id = c.id);
  get diagnostics nb_contacts = row_count;
  delete from public.suivi_synchros where commence_le < now() - interval '30 days';
  get diagnostics nb_synchros = row_count;
  return jsonb_build_object('seances', nb_seances, 'contacts', nb_contacts, 'synchros', nb_synchros);
end $$;
revoke execute on function public.suivi_purger() from public, anon, authenticated;

select cron.schedule('revolia-live-suivi-purge', '27 3 * * *', 'select public.suivi_purger()');
