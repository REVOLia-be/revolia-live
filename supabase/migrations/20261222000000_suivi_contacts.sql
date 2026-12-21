-- =============================================================================
-- REVOLia Live — migration 32 : contacts suivi ajoutés depuis la console (jalon 3)
-- La fonction Edge suivi-contacts écrit dans Notion ; ici, la base vérifie qui demande
-- et décide quelles commandes peuvent être modifiées. Aucune table nouvelle.
-- =============================================================================

-- Commandes Notion visées par un ajout ou un retrait, après contrôles (administrateurs).
--   p_contact : personne déjà connue de l'application (sinon null : recherche ou nouvelle fiche).
create or replace function public.suivi_admin_contact_cibles(
  p_organisme uuid, p_seances uuid[], p_contact uuid default null, p_ajouter boolean default true)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  o public.suivi_organismes;
  c public.suivi_contacts;
  v_seances jsonb;
  attendues int := (select count(distinct x) from unnest(p_seances) x);
begin
  perform public.suivi_exiger_admin();
  select * into o from public.suivi_organismes where id = p_organisme;
  if o.id is null then raise exception 'Organisme introuvable. Recharge la page.' using errcode = 'P0002'; end if;
  if not o.suivi_client then
    raise exception 'Cet organisme n''a pas de page de suivi : aucun contact ne peut y être ajouté.' using errcode = '22023';
  end if;
  if attendues = 0 then raise exception 'Choisis au moins une séance.' using errcode = '22023'; end if;
  if attendues > 30 then raise exception 'Choisis 30 séances au maximum à la fois.' using errcode = '22023'; end if;

  if p_contact is not null then
    select * into c from public.suivi_contacts where id = p_contact;
    if c.id is null then raise exception 'Personne introuvable. Recharge la page.' using errcode = 'P0002'; end if;
    if p_ajouter and coalesce(btrim(c.email), '') = '' then
      raise exception 'Cette personne n''a pas d''email. Ajoute-le dans Notion, puis recommence.' using errcode = '22023';
    end if;
  end if;

  -- Une séance annulée ne reçoit pas de nouveau contact : il recevrait un email d'annulation.
  select jsonb_agg(jsonb_build_object('notion_id', s.notion_id, 'titre', s.titre) order by s.debut nulls last, s.titre)
  into v_seances
  from public.suivi_seances s
  where s.id = any (p_seances) and s.organisme_id = o.id and not s.absente_de_notion
    and (not p_ajouter or s.statut_notion not ilike 'annul%');
  if coalesce(jsonb_array_length(v_seances), 0) <> attendues then
    raise exception 'Une séance choisie a changé dans Notion. Recharge la page et recommence.' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'seances', v_seances,
    'contact', case when c.id is null then null
                    else jsonb_build_object('notion_id', c.notion_id, 'nom', c.nom, 'email', c.email) end);
end $$;
revoke execute on function public.suivi_admin_contact_cibles(uuid, uuid[], uuid, boolean) from public, anon;
grant execute on function public.suivi_admin_contact_cibles(uuid, uuid[], uuid, boolean) to authenticated;

-- Séances de la console : l'identifiant de chaque contact s'ajoute (bouton « Retirer »).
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
      'contact', (select jsonb_build_object('nom', c.nom, 'email', c.email) from public.suivi_contacts c where c.id = s.contact_id),
      'contacts', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nom', c.nom, 'email', c.email) order by c.nom)
                            from public.suivi_contacts c where c.id = any (s.contact_ids)), '[]'::jsonb),
      'alertes', to_jsonb(public.suivi_alertes(s))
    ) order by s.debut nulls last, s.titre)
    from public.suivi_seances s
    left join public.suivi_sequences sq on sq.id = s.sequence_id
    where not s.absente_de_notion
      and coalesce(s.fin, s.debut, now()) >= now() - interval '1 day'
      and (case when p_organisme is null then s.organisme_id is null else s.organisme_id = p_organisme end)
  ), '[]'::jsonb);
end $$;
