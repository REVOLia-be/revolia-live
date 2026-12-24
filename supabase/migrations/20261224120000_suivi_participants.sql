-- =============================================================================
-- REVOLia Live — Suivi : la liste des participants d'une formation (étape 1)
-- =============================================================================
-- Demande de JF du 24/12/2026. Voir docs/SPEC-PARTICIPANTS.md.
-- Une « formation » = toutes les séances d'un parcours (même séquence Notion, même organisme),
-- ou une séance seule. Le responsable de l'organisme, le formateur et l'administration tiennent la même liste.
-- Rien n'existe tant que « Inscriptions dans REVOLia Live » n'est pas activé pour l'organisme.
-- Ces noms ne vont jamais dans Notion. Aucun compte et aucun email à cette étape.
-- À ne pas confondre avec la table `participants` (pseudos des quiz en direct) : aucun lien entre les deux.
-- =============================================================================

alter table public.suivi_organismes add column inscriptions boolean not null default false;

-- Une personne sur la liste d'une formation. Ce n'est pas un compte.
create table public.suivi_inscrits (
  id           uuid primary key default gen_random_uuid(),
  -- La liste appartient à l'organisme : si une séance change d'organisme, le nouveau ne voit aucun nom.
  organisme_id uuid not null references public.suivi_organismes (id) on delete cascade,
  prenom       text not null check (char_length(prenom) between 1 and 80),
  nom          text not null check (char_length(nom) between 1 and 80),
  email        text check (char_length(email) between 3 and 254),
  ajoute_role  text not null check (ajoute_role in ('responsable', 'formateur', 'admin')),
  ajoute_par   text not null default '',
  ajoute_le    timestamptz not null default now()
);
create index on public.suivi_inscrits (organisme_id);

-- Les séances auxquelles elle est attendue (« retirer d'un jour » = enlever une ligne).
create table public.suivi_inscriptions (
  inscrit_id uuid not null references public.suivi_inscrits (id) on delete cascade,
  seance_id  uuid not null references public.suivi_seances (id) on delete cascade,
  primary key (inscrit_id, seance_id)
);
create index on public.suivi_inscriptions (seance_id);

-- « Ma liste est complète » : une ligne par séance de la formation.
create table public.suivi_listes_completes (
  seance_id uuid primary key references public.suivi_seances (id) on delete cascade,
  role      text not null check (role in ('responsable', 'formateur', 'admin')),
  par       text not null default '',
  le        timestamptz not null default now()
);

-- Trace : qui a ajouté, corrigé ou retiré qui (lue par l'administration seulement).
create table public.suivi_inscrits_journal (
  id        bigint generated always as identity primary key,
  seance_id uuid not null references public.suivi_seances (id) on delete cascade,
  quoi      text not null check (quoi in ('ajout', 'correction', 'retrait', 'retrait_jour', 'remise_jour', 'complete', 'rouverte')),
  personne  text,
  role      text not null,
  par       text not null default '',
  le        timestamptz not null default now()
);
create index on public.suivi_inscrits_journal (seance_id);

alter table public.suivi_inscrits         enable row level security;
alter table public.suivi_inscriptions     enable row level security;
alter table public.suivi_listes_completes enable row level security;
alter table public.suivi_inscrits_journal enable row level security;
revoke all on public.suivi_inscrits, public.suivi_inscriptions, public.suivi_listes_completes, public.suivi_inscrits_journal
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Règles communes
-- -----------------------------------------------------------------------------
create or replace function public.suivi_seance_finie(s public.suivi_seances)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(coalesce(s.fin, s.debut + interval '4 hours') < now(), false)
$$;

-- Les séances de la même formation, sans les annulées ni celles disparues de Notion.
create or replace function public.suivi_seances_formation(p_seance uuid)
returns setof public.suivi_seances language sql stable set search_path = '' as $$
  select x.*
  from public.suivi_seances s
  join public.suivi_seances x on x.id = s.id
    or (x.sequence_id = s.sequence_id and x.organisme_id = s.organisme_id)
  where s.id = p_seance and not x.absente_de_notion and x.statut_notion is distinct from 'Annulé'
$$;

-- Pour comparer deux personnes : majuscules et espaces ne comptent pas.
create or replace function public.suivi_cle_nom(p_prenom text, p_nom text)
returns text language sql immutable set search_path = '' as $$
  select lower(p_prenom || '|' || p_nom)
$$;

-- Texte saisi ou importé : espaces en trop et caractères invisibles retirés.
create or replace function public.suivi_texte_net(p text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(translate(coalesce(p, ''), chr(160) || chr(8203) || chr(65279), ' '), '[[:space:][:cntrl:]]+', ' ', 'g'))
$$;

-- Prénom, nom et email prêts à enregistrer ; une phrase claire si quelque chose ne va pas.
create or replace function public.suivi_personne_nette(p jsonb, out prenom text, out nom text, out email text)
language plpgsql immutable set search_path = '' as $$
begin
  prenom := public.suivi_texte_net(p->>'prenom');
  nom := public.suivi_texte_net(p->>'nom');
  email := nullif(lower(public.suivi_texte_net(p->>'email')), '');
  if prenom = '' or nom = '' then
    raise exception 'Il faut un prénom et un nom pour chaque personne.' using errcode = '22023';
  end if;
  if char_length(prenom) > 80 or char_length(nom) > 80 then
    raise exception 'Le prénom et le nom : 80 caractères maximum chacun.' using errcode = '22023';
  end if;
  if email is not null and (char_length(email) > 254 or email !~ '^[^[:space:]@<>,;"]+@[^[:space:]@<>,;"]+\.[^[:space:]@<>,;".]{2,}$') then
    raise exception 'L''adresse « % » ne semble pas correcte.', left(email, 100) using errcode = '22023';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Lire et modifier la liste (jamais appelé directement : voir les deux portes d'entrée)
-- -----------------------------------------------------------------------------
-- p_seances : les séances de la formation que CETTE personne peut voir. Rien n'est lu ni écrit en dehors.
create or replace function public.suivi_participants_etat(p_organisme uuid, p_seances uuid[], p_role text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'modifiable', p_role = 'admin' or exists (
      select 1 from public.suivi_seances s where s.id = any (p_seances) and not public.suivi_seance_finie(s)),
    -- Nombre prévu dans Notion ; null = pas indiqué (15 places par défaut).
    'places', (select max(s.participants_prevus) from public.suivi_seances s where s.id = any (p_seances) and s.participants_prevus > 0),
    'complete', (select jsonb_build_object('le', l.le, 'par', case when l.role = 'responsable' or p_role <> 'responsable' then l.par else 'REVOLia' end)
                 from public.suivi_listes_completes l where l.seance_id = any (p_seances) order by l.le limit 1),
    'seances', (select jsonb_agg(jsonb_build_object('id', s.id, 'titre', s.titre, 'debut', s.debut, 'finie', public.suivi_seance_finie(s))
                                 order by s.debut nulls last, s.titre)
                from public.suivi_seances s where s.id = any (p_seances)),
    'inscrits', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'prenom', i.prenom, 'nom', i.nom, 'email', i.email, 'seances', x.seances,
               'ajoute_le', i.ajoute_le,
               -- Le client ne voit jamais le nom d'un formateur.
               'ajoute_par', case when i.ajoute_role = 'responsable' or p_role <> 'responsable' then i.ajoute_par else 'REVOLia' end)
             order by lower(i.nom), lower(i.prenom), i.id)
      from public.suivi_inscrits i
      join (select n.inscrit_id, jsonb_agg(n.seance_id) as seances from public.suivi_inscriptions n
            where n.seance_id = any (p_seances) group by n.inscrit_id) x on x.inscrit_id = i.id
      where i.organisme_id = p_organisme), '[]'::jsonb),
    'historique', case when p_role = 'admin' then coalesce((
      select jsonb_agg(to_jsonb(h) order by h.le desc, h.id desc) from (
        select j.id, j.quoi, j.personne, j.role, j.par, j.le, s.debut as jour
        from public.suivi_inscrits_journal j join public.suivi_seances s on s.id = j.seance_id
        where j.seance_id = any (p_seances) order by j.le desc, j.id desc limit 50) h), '[]'::jsonb) end)
$$;

create or replace function public.suivi_participants_agir(
  p_organisme uuid, p_seances uuid[], p_role text, p_par text, p_action text, p_donnees jsonb)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  v_ouvertes  uuid[];
  v_premiere  uuid;
  v_inscrit   public.suivi_inscrits;
  v_seance    uuid;
  v_id        uuid;
  l           jsonb;
  p           record;
  nb_ajoutes  int := 0;
  nb_deja     int := 0;
  nb_emails   int := 0;
  v_fait      jsonb := '{}'::jsonb;
begin
  if p_action is null or p_action not in ('lire', 'ajouter', 'corriger', 'retirer', 'remettre', 'complete') then
    raise exception 'Action inconnue.' using errcode = '22023';
  end if;
  if p_action = 'lire' then
    return public.suivi_participants_etat(p_organisme, p_seances, p_role);
  end if;

  -- Une modification à la fois par organisme : deux clics ou deux personnes ne créent pas de doublon.
  perform pg_advisory_xact_lock(hashtextextended('suivi_inscrits:' || p_organisme::text, 0));

  -- Les jours passés ne changent plus (sauf pour l'administration, une fois tout terminé ou pour un retrait).
  select array_agg(s.id order by s.debut nulls last, s.id) into v_ouvertes
  from public.suivi_seances s where s.id = any (p_seances) and not public.suivi_seance_finie(s);
  if v_ouvertes is null then
    if p_role <> 'admin' then
      raise exception '%', case when p_role = 'responsable'
        then 'La formation est terminée : la liste ne peut plus être modifiée. Contactez REVOLia pour une correction.'
        else 'La formation est terminée : la liste ne peut plus être modifiée. Demande à JF pour une correction.' end using errcode = '22023';
    end if;
    v_ouvertes := p_seances;
  end if;
  v_premiere := v_ouvertes[1];

  if p_action = 'ajouter' then
    if jsonb_typeof(p_donnees->'personnes') is distinct from 'array' or jsonb_array_length(p_donnees->'personnes') = 0 then
      raise exception 'Aucune personne à ajouter.' using errcode = '22023';
    end if;
    if jsonb_array_length(p_donnees->'personnes') + (select count(distinct n.inscrit_id) from public.suivi_inscriptions n where n.seance_id = any (p_seances)) > 300 then
      raise exception '300 personnes maximum par formation.' using errcode = '22023';
    end if;
    for l in select * from jsonb_array_elements(p_donnees->'personnes') loop
      p := public.suivi_personne_nette(l);
      -- Déjà sur la liste : même nom, et même adresse (ou une adresse manquante d'un côté).
      select i.* into v_inscrit from public.suivi_inscrits i
      where i.organisme_id = p_organisme and public.suivi_cle_nom(i.prenom, i.nom) = public.suivi_cle_nom(p.prenom, p.nom)
        and (i.email = p.email or i.email is null or p.email is null)
        and exists (select 1 from public.suivi_inscriptions n where n.inscrit_id = i.id and n.seance_id = any (p_seances))
      order by (i.email is not distinct from p.email) desc, i.ajoute_le limit 1;
      if v_inscrit.id is not null then
        -- Retirée des jours restants puis ajoutée à nouveau : elle y revient.
        if not exists (select 1 from public.suivi_inscriptions n where n.inscrit_id = v_inscrit.id and n.seance_id = any (v_ouvertes)) then
          insert into public.suivi_inscriptions (inscrit_id, seance_id) select v_inscrit.id, unnest(v_ouvertes);
          update public.suivi_inscrits set email = coalesce(email, p.email) where id = v_inscrit.id;
          insert into public.suivi_inscrits_journal (seance_id, quoi, personne, role, par) values (v_premiere, 'ajout', p.prenom || ' ' || p.nom, p_role, p_par);
          nb_ajoutes := nb_ajoutes + 1;
        elsif v_inscrit.email is null and p.email is not null then
          update public.suivi_inscrits set email = p.email where id = v_inscrit.id;
          insert into public.suivi_inscrits_journal (seance_id, quoi, personne, role, par) values (v_premiere, 'correction', p.prenom || ' ' || p.nom, p_role, p_par);
          nb_emails := nb_emails + 1;
        else
          nb_deja := nb_deja + 1;
        end if;
        continue;
      end if;
      insert into public.suivi_inscrits (organisme_id, prenom, nom, email, ajoute_role, ajoute_par)
      values (p_organisme, p.prenom, p.nom, p.email, p_role, p_par) returning id into v_id;
      insert into public.suivi_inscriptions (inscrit_id, seance_id) select v_id, unnest(v_ouvertes);
      insert into public.suivi_inscrits_journal (seance_id, quoi, personne, role, par) values (v_premiere, 'ajout', p.prenom || ' ' || p.nom, p_role, p_par);
      nb_ajoutes := nb_ajoutes + 1;
    end loop;
    v_fait := jsonb_build_object('ajoutes', nb_ajoutes, 'deja', nb_deja, 'emails', nb_emails);

  elsif p_action = 'complete' then
    if coalesce((p_donnees->>'valeur')::boolean, true) then
      insert into public.suivi_listes_completes (seance_id, role, par) select unnest(p_seances), p_role, p_par on conflict (seance_id) do nothing;
      insert into public.suivi_inscrits_journal (seance_id, quoi, role, par) values (v_premiere, 'complete', p_role, p_par);
    else
      delete from public.suivi_listes_completes where seance_id = any (p_seances);
      insert into public.suivi_inscrits_journal (seance_id, quoi, role, par) values (v_premiere, 'rouverte', p_role, p_par);
    end if;

  else
    -- La personne doit être sur une des séances que l'appelant peut voir.
    select i.* into v_inscrit from public.suivi_inscrits i
    where i.id = (p_donnees->>'id')::uuid and i.organisme_id = p_organisme
      and exists (select 1 from public.suivi_inscriptions n where n.inscrit_id = i.id and n.seance_id = any (p_seances));
    if v_inscrit.id is null then
      raise exception 'Cette personne n''est plus sur la liste.' using errcode = 'P0002';
    end if;

    if p_action = 'corriger' then
      p := public.suivi_personne_nette(p_donnees);
      if v_inscrit.email is not null and p.email is distinct from v_inscrit.email then
        -- Autre adresse = nouvelle inscription : ce qui sera attaché à l'ancienne adresse ne suit jamais.
        insert into public.suivi_inscrits (organisme_id, prenom, nom, email, ajoute_role, ajoute_par, ajoute_le)
        values (p_organisme, p.prenom, p.nom, p.email, v_inscrit.ajoute_role, v_inscrit.ajoute_par, v_inscrit.ajoute_le) returning id into v_id;
        update public.suivi_inscriptions set inscrit_id = v_id where inscrit_id = v_inscrit.id;
        delete from public.suivi_inscrits where id = v_inscrit.id;
      else
        update public.suivi_inscrits set prenom = p.prenom, nom = p.nom, email = p.email where id = v_inscrit.id;
      end if;
      insert into public.suivi_inscrits_journal (seance_id, quoi, personne, role, par) values (v_premiere, 'correction', p.prenom || ' ' || p.nom, p_role, p_par);

    else
      v_seance := nullif(p_donnees->>'seance', '')::uuid;
      if v_seance is not null and not (v_seance = any (case when p_role = 'admin' then p_seances else v_ouvertes end)) then
        raise exception 'Ce jour ne peut plus être modifié.' using errcode = '22023';
      end if;
      if p_action = 'remettre' then
        if v_seance is null then raise exception 'Choisis un jour.' using errcode = '22023'; end if;
        insert into public.suivi_inscriptions (inscrit_id, seance_id) values (v_inscrit.id, v_seance) on conflict do nothing;
      else
        -- Retrait complet : les jours déjà passés restent (la personne y était attendue), sauf si l'administration retire.
        delete from public.suivi_inscriptions
        where inscrit_id = v_inscrit.id
          and seance_id = any (case when v_seance is not null then array[v_seance] when p_role = 'admin' then p_seances else v_ouvertes end);
        delete from public.suivi_inscrits i
        where i.id = v_inscrit.id and not exists (select 1 from public.suivi_inscriptions n where n.inscrit_id = i.id);
      end if;
      insert into public.suivi_inscrits_journal (seance_id, quoi, personne, role, par)
      values (coalesce(v_seance, v_premiere), case when p_action = 'remettre' then 'remise_jour' when v_seance is null then 'retrait' else 'retrait_jour' end,
              v_inscrit.prenom || ' ' || v_inscrit.nom, p_role, p_par);
    end if;
  end if;
  return public.suivi_participants_etat(p_organisme, p_seances, p_role) || jsonb_build_object('fait', v_fait);
end $$;

-- -----------------------------------------------------------------------------
-- 3. Les deux portes d'entrée : les droits sont revérifiés à chaque demande
-- -----------------------------------------------------------------------------
-- Renvoient null (la page n'affiche rien) quand l'organisme n'a pas les inscriptions ou que la séance ne s'y prête pas.
-- Le responsable, connecté par email sur suivi.revolia.be : toutes les séances confirmées de SES organismes.
create or replace function public.suivi_participants_client(p_connexion text, p_seance uuid, p_action text default 'lire', p_donnees jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_contact public.suivi_contacts;
  v_org     uuid;
  v_actif   boolean;
  v_seances uuid[];
begin
  select c.* into v_contact from public.suivi_connexions x join public.suivi_contacts c on c.id = x.contact_id
  where x.jeton_hash = public.suivi_empreinte(p_connexion) and x.revoquee_le is null and x.expire_le > now();
  if v_contact.id is null or not exists (select 1 from public.suivi_organismes_du_contact(v_contact.id)) then
    raise exception 'Votre connexion a expiré. Saisissez à nouveau votre adresse email.' using errcode = '28000';
  end if;
  select s.organisme_id, o.inscriptions into v_org, v_actif
  from public.suivi_seances s join public.suivi_organismes o on o.id = s.organisme_id
  where s.id = p_seance and public.suivi_statut_client(s) in ('confirmee', 'realisee')
    and s.organisme_id in (select public.suivi_organismes_du_contact(v_contact.id));
  if v_org is not null and v_actif then
    select array_agg(x.id) into v_seances from public.suivi_seances_formation(p_seance) x
    where public.suivi_statut_client(x) in ('confirmee', 'realisee');
  end if;
  if v_seances is null then
    if p_action = 'lire' then return null; end if;
    raise exception 'Cette liste n''est pas accessible.' using errcode = '42501';
  end if;
  return public.suivi_participants_agir(v_org, v_seances, 'responsable', v_contact.nom, p_action, p_donnees);
end $$;

-- L'administration (p_admin) : toute séance pas annulée. Le formateur : ses propres séances confirmées, même dans un parcours partagé.
create or replace function public.suivi_participants_equipe(p_seance uuid, p_admin boolean, p_action text default 'lire', p_donnees jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_compte  uuid := public.suivi_compte_connecte();
  v_fiches  uuid[];
  v_org     uuid;
  v_seances uuid[];
  v_par     text;
begin
  if coalesce(p_admin, false) then perform public.suivi_exiger_admin(); end if;
  v_fiches := public.suivi_fiches_du_compte(v_compte);
  select array_agg(x.id) into v_seances from public.suivi_seances_formation(p_seance) x
  where coalesce(p_admin, false) or (x.formateur_ids && v_fiches and public.suivi_statut_client(x) in ('confirmee', 'realisee'));
  select o.id into v_org from public.suivi_seances s join public.suivi_organismes o on o.id = s.organisme_id and o.inscriptions
  where s.id = p_seance;
  if v_org is null or v_seances is null or not (p_seance = any (v_seances)) then
    if p_action = 'lire' then return null; end if;
    raise exception 'Cette liste n''est pas accessible.' using errcode = '42501';
  end if;
  select coalesce((select f.nom from public.suivi_formateurs f where f.id = any (v_fiches) limit 1), c.email) into v_par
  from public.formateurs c where c.id = v_compte;
  return public.suivi_participants_agir(v_org, v_seances, case when coalesce(p_admin, false) then 'admin' else 'formateur' end, coalesce(v_par, ''), p_action, p_donnees);
end $$;

-- -----------------------------------------------------------------------------
-- 4. Administration : le réglage, et les listes en un coup d'œil
-- -----------------------------------------------------------------------------
create or replace function public.suivi_admin_regler_inscriptions(p_organisme uuid, p_actif boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  update public.suivi_organismes set inscriptions = coalesce(p_actif, false), maj_le = now() where id = p_organisme;
  if not found then raise exception 'Organisme introuvable.' using errcode = 'P0002'; end if;
end $$;

create or replace function public.suivi_admin_inscriptions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  return jsonb_build_object(
    'organismes', coalesce((select jsonb_agg(id) from public.suivi_organismes where inscriptions), '[]'::jsonb),
    -- Séances à venir seulement : nombre d'inscrits et liste déclarée complète.
    'seances', coalesce((
      select jsonb_object_agg(s.id, jsonb_build_object(
        'inscrits', (select count(*) from public.suivi_inscriptions n join public.suivi_inscrits i on i.id = n.inscrit_id
                     where n.seance_id = s.id and i.organisme_id = s.organisme_id),
        'complete', exists (select 1 from public.suivi_listes_completes l where l.seance_id = s.id)))
      from public.suivi_seances s join public.suivi_organismes o on o.id = s.organisme_id and o.inscriptions
      where not s.absente_de_notion and s.statut_notion is distinct from 'Annulé' and not public.suivi_seance_finie(s)), '{}'::jsonb));
end $$;

-- -----------------------------------------------------------------------------
-- 5. Une séance rejoint un parcours dans Notion (souvent après coup)
-- -----------------------------------------------------------------------------
-- La même personne inscrite sur deux séances regroupées devient une seule ligne ; une séance encore sans personne
-- reçoit les inscrits du parcours. Une séance qui a déjà sa liste la garde telle quelle.
create or replace function public.suivi_inscriptions_regrouper()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.sequence_id is null or new.organisme_id is null or public.suivi_seance_finie(new) then return null; end if;
  if not exists (select 1 from public.suivi_seances s join public.suivi_inscriptions n on n.seance_id = s.id
                 where s.sequence_id = new.sequence_id and s.organisme_id = new.organisme_id) then return null; end if;
  for r in
    select i.id, first_value(i.id) over (partition by public.suivi_cle_nom(i.prenom, i.nom), i.email order by i.ajoute_le, i.id) as garde
    from public.suivi_inscrits i
    where i.organisme_id = new.organisme_id and exists (
      select 1 from public.suivi_inscriptions n join public.suivi_seances s on s.id = n.seance_id
      where n.inscrit_id = i.id and s.sequence_id = new.sequence_id and s.organisme_id = new.organisme_id)
  loop
    continue when r.id = r.garde;
    insert into public.suivi_inscriptions (inscrit_id, seance_id)
    select r.garde, n.seance_id from public.suivi_inscriptions n where n.inscrit_id = r.id on conflict do nothing;
    delete from public.suivi_inscrits where id = r.id;
  end loop;
  insert into public.suivi_inscriptions (inscrit_id, seance_id)
  select distinct n.inscrit_id, vide.id
  from public.suivi_seances vide
  join public.suivi_seances s on s.sequence_id = vide.sequence_id and s.organisme_id = vide.organisme_id
    and not s.absente_de_notion and s.statut_notion is distinct from 'Annulé' and not public.suivi_seance_finie(s)
  join public.suivi_inscriptions n on n.seance_id = s.id
  join public.suivi_inscrits i on i.id = n.inscrit_id and i.organisme_id = new.organisme_id
  where vide.sequence_id = new.sequence_id and vide.organisme_id = new.organisme_id and not public.suivi_seance_finie(vide)
    and not exists (select 1 from public.suivi_inscriptions n2 where n2.seance_id = vide.id)
  on conflict do nothing;
  return null;
end $$;
create trigger suivi_seances_regrouper_ajout after insert on public.suivi_seances
  for each row execute function public.suivi_inscriptions_regrouper();
create trigger suivi_seances_regrouper_maj after update of sequence_id, organisme_id on public.suivi_seances
  for each row when (old.sequence_id is distinct from new.sequence_id or old.organisme_id is distinct from new.organisme_id)
  execute function public.suivi_inscriptions_regrouper();

-- -----------------------------------------------------------------------------
-- 6. RGPD : tout est effacé 12 mois après la dernière séance de la personne
-- -----------------------------------------------------------------------------
create or replace function public.suivi_purger_inscrits()
returns int language plpgsql volatile security definer set search_path = '' as $$
declare nb int;
begin
  delete from public.suivi_inscrits i
  where not exists (select 1 from public.suivi_inscriptions n join public.suivi_seances s on s.id = n.seance_id
                    where n.inscrit_id = i.id and coalesce(s.fin, s.debut, s.cree_le) >= now() - interval '12 months');
  get diagnostics nb = row_count;
  delete from public.suivi_inscrits_journal j
  using public.suivi_seances s
  where s.id = j.seance_id and greatest(j.le, coalesce(s.fin, s.debut, s.cree_le)) < now() - interval '12 months';
  return nb;
end $$;
select cron.schedule('revolia-live-suivi-purge-inscrits', '57 3 * * *', 'select public.suivi_purger_inscrits()');

-- -----------------------------------------------------------------------------
-- 7. Rappel J-7 : ne plus réclamer la liste quand elle est déclarée complète ici
-- -----------------------------------------------------------------------------
-- Seule la ligne « participants_remplis » (et la jointure qu'elle demande) change par rapport à la version précédente.
create or replace function public.suivi_email_donnees(p_email uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e public.suivi_emails;
begin
  select * into e from public.suivi_emails where id = p_email;
  if e.id is null then return null; end if;
  return jsonb_build_object(
    'id', e.id,
    'type', e.type,
    'statut', e.statut,
    'details', e.details,
    'bloque', public.suivi_email_blocage(e),
    'destinataire', case when e.formateur_id is null
      then (select jsonb_build_object('nom', c.nom, 'email', c.email) from public.suivi_contacts c where c.id = e.contact_id)
      else (select jsonb_build_object('nom', f.nom, 'email', f.email) from public.suivi_formateurs f where f.id = e.formateur_id) end,
    'organisme', (select o.nom from public.suivi_organismes o where o.id = e.organisme_id),
    'reglages', (select jsonb_build_object('repondre_a', g.repondre_a, 'copie_cachee', g.copie_cachee, 'signature', g.signature)
                 from public.suivi_reglages g),
    'seances', coalesce((
      select jsonb_agg(jsonb_build_object(
        'titre', s.titre,
        'sequence', sq.titre,
        'debut', s.debut,
        'fin', s.fin,
        'horaire_a_confirmer', s.horaire_a_confirmer,
        'lieu', case when s.modalite = 'en_ligne' then null else s.lieu end,
        'en_ligne', s.modalite = 'en_ligne',
        'participants_prevus', s.participants_prevus,
        'numero_po', s.numero_po,
        'inscriptions_par', s.inscriptions_par,
        'participants_remplis', s.participants_remplis or (o.inscriptions and exists (select 1 from public.suivi_listes_completes l where l.seance_id = s.id))
      ) order by s.debut nulls last)
      from public.suivi_seances s
      left join public.suivi_sequences sq on sq.id = s.sequence_id
      left join public.suivi_organismes o on o.id = s.organisme_id
      where s.id = any (e.seance_ids) and not s.absente_de_notion), '[]'::jsonb));
end $$;

revoke execute on function public.suivi_seance_finie(public.suivi_seances), public.suivi_seances_formation(uuid),
  public.suivi_cle_nom(text, text), public.suivi_texte_net(text), public.suivi_personne_nette(jsonb),
  public.suivi_participants_etat(uuid, uuid[], text), public.suivi_participants_agir(uuid, uuid[], text, text, text, jsonb),
  public.suivi_inscriptions_regrouper(), public.suivi_purger_inscrits() from public, anon, authenticated;
revoke execute on function public.suivi_participants_client(text, uuid, text, jsonb),
  public.suivi_participants_equipe(uuid, boolean, text, jsonb), public.suivi_admin_regler_inscriptions(uuid, boolean),
  public.suivi_admin_inscriptions() from public, anon;
grant execute on function public.suivi_participants_client(text, uuid, text, jsonb) to anon, authenticated;
grant execute on function public.suivi_participants_equipe(uuid, boolean, text, jsonb),
  public.suivi_admin_regler_inscriptions(uuid, boolean), public.suivi_admin_inscriptions() to authenticated;
