-- =============================================================================
-- REVOLia Live — Suivi : le responsable d'un organisme change
-- =============================================================================
-- Demande de JF du 24/12/2026 : couper facilement l'accès de l'ancien responsable.
-- « Couper l'accès » existait déjà et agissait tout de suite. Quatre trous sont fermés ici :
--   1. deux fiches Notion avec la même adresse : couper l'une laissait passer l'autre ;
--   2. une fiche Notion dont on remplace l'adresse par celle du successeur : l'ancien restait connecté ;
--   3. une personne coupée puis retirée de toutes ses séances : la purge oubliait la coupure ;
--   4. une séance dont le seul contact est coupé n'était pas signalée : plus personne n'était prévenu.
-- Voir docs/SPEC-SUIVI-CLIENT.md, « Le responsable change ».
-- =============================================================================

-- Tout ce qui ouvre la porte à une personne : appareils connectés, liens pas encore utilisés, agendas.
create or replace function public.suivi_fermer_acces(p_contact uuid)
returns void language plpgsql volatile set search_path = '' as $$
begin
  update public.suivi_connexions set revoquee_le = now() where contact_id = p_contact and revoquee_le is null;
  update public.suivi_demandes_lien set expire_le = now() - interval '1 second'
  where contact_id = p_contact and utilise_le is null and expire_le >= now();
  update public.suivi_agendas set arrete_le = now() where contact_id = p_contact and arrete_le is null;
end $$;

-- La coupure vise une adresse email, pas une fiche : une nouvelle fiche avec une adresse coupée naît coupée.
create or replace function public.suivi_contact_garder_coupure()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.acces_coupe and new.email is not null
     and exists (select 1 from public.suivi_contacts c where c.email = new.email and c.acces_coupe and c.notion_id <> new.notion_id) then
    new.acces_coupe := true;
  end if;
  return new;
end $$;
create trigger suivi_contacts_garder_coupure before insert or update of email on public.suivi_contacts
  for each row execute function public.suivi_contact_garder_coupure();

-- Adresse changée ou effacée dans Notion : c'est peut-être quelqu'un d'autre, qui devra se connecter avec sa propre boîte mail.
create or replace function public.suivi_contact_adresse_changee()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.suivi_fermer_acces(new.id);
  return null;
end $$;
create trigger suivi_contacts_adresse_changee after update of email on public.suivi_contacts
  for each row when (old.email is distinct from new.email) execute function public.suivi_contact_adresse_changee();

-- Couper ou rendre l'accès : toutes les fiches qui ont la même adresse.
create or replace function public.suivi_admin_regler_contact(p_contact uuid, p_acces boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text;
  v_id    uuid;
begin
  perform public.suivi_exiger_admin();
  select email into v_email from public.suivi_contacts where id = p_contact;
  if not found then raise exception 'Personne introuvable.' using errcode = 'P0002'; end if;
  for v_id in select id from public.suivi_contacts where id = p_contact or email = v_email loop
    update public.suivi_contacts set acces_coupe = not p_acces, maj_le = now() where id = v_id;
    if not p_acces then
      perform public.suivi_fermer_acces(v_id);
      -- Ses emails pas encore partis n'ont plus de sens. Effacés : ils seront préparés à nouveau si l'accès est rendu.
      delete from public.suivi_emails where contact_id = v_id and statut in ('a_valider', 'programme');
    end if;
  end loop;
end $$;

-- Un contact coupé ne reçoit rien : une séance qui n'a que lui n'a personne à prévenir. Seule cette condition change.
create or replace function public.suivi_alertes(s public.suivi_seances)
returns text[] language plpgsql stable set search_path = '' as $$
declare
  a text[] := '{}';
begin
  if s.organisme_id is null then
    a := a || (case when s.organisme_ambigu then 'organisme_a_verifier' else 'organisme_manquant' end);
  end if;
  if not exists (select 1 from public.suivi_contacts c
                 where c.id = any (s.contact_ids) and coalesce(btrim(c.email), '') <> '' and not c.acces_coupe) then
    a := a || 'contact_manquant'::text;
  end if;
  if s.debut is null then a := a || 'date_manquante'::text;
  elsif s.horaire_a_confirmer then a := a || 'horaire_manquant'::text; end if;
  if coalesce(s.modalite, '') <> 'en_ligne'
     and (s.lieu is null or btrim(s.lieu) = '' or s.lieu ilike '%confirmer%') then
    a := a || 'lieu_a_confirmer'::text;
  end if;
  return a;
end $$;

-- Purge : une personne coupée est gardée 5 ans après la coupure, comme le reste, pour que la coupure ne soit pas oubliée.
-- Seule la suppression des contacts change.
create or replace function public.suivi_purger()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare nb_seances int; nb_contacts int; nb_synchros int; nb_demandes int; nb_connexions int; nb_emails int;
begin
  delete from public.suivi_seances
  where coalesce(fin, debut, cree_le) < now() - interval '5 years';
  get diagnostics nb_seances = row_count;
  delete from public.suivi_emails where cree_le < now() - interval '5 years';
  get diagnostics nb_emails = row_count;
  delete from public.suivi_contacts c
  where not exists (select 1 from public.suivi_seances s where c.id = any (s.contact_ids) or s.contact_id = c.id)
    and not (c.acces_coupe and c.maj_le > now() - interval '5 years');
  get diagnostics nb_contacts = row_count;
  delete from public.suivi_synchros where commence_le < now() - interval '30 days';
  get diagnostics nb_synchros = row_count;
  delete from public.suivi_demandes_lien where cree_le < now() - interval '30 days';
  get diagnostics nb_demandes = row_count;
  delete from public.suivi_connexions where least(expire_le, coalesce(revoquee_le, expire_le)) < now() - interval '90 days';
  get diagnostics nb_connexions = row_count;
  return jsonb_build_object('seances', nb_seances, 'contacts', nb_contacts, 'synchros', nb_synchros,
                            'demandes', nb_demandes, 'connexions', nb_connexions, 'emails', nb_emails);
end $$;

revoke execute on function public.suivi_fermer_acces(uuid), public.suivi_contact_garder_coupure(),
  public.suivi_contact_adresse_changee() from public, anon, authenticated;
