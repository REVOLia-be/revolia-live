-- =============================================================================
-- REVOLia Live — Accueil d'un formateur : signaler une personne invitée sans fiche Notion
-- =============================================================================
-- Essai de JF du 23/12/2026 : sans fiche « Formateurs » à son adresse, la personne invitée est arrêtée aux
-- étapes « agenda » et « jours ». L'administration le voit maintenant, avant et après la première connexion.
-- Seule admin_accueil change : « relie » par invitation, et « sans_fiche ».
-- =============================================================================

create or replace function public.admin_accueil()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin() then
    raise exception 'Réservé aux administrateurs.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    -- Fiches « Formateurs » de Notion qui n'ont ni compte ni invitation. Sans adresse, on ne peut pas inviter.
    'fiches', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'nom', f.nom, 'email', f.email, 'rappels', f.rappels) order by f.nom)
      from public.suivi_formateurs f
      where not f.absent_de_notion
        and not exists (select 1 from public.formateurs c where lower(btrim(c.email)) = f.email)
        and not exists (select 1 from public.formateurs_invitations i where i.email = f.email)), '[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'nom', i.nom, 'email', i.email, 'cree_le', i.cree_le,
        'relie', exists (select 1 from public.suivi_formateurs f where f.email = i.email and not f.absent_de_notion)) order by i.cree_le desc)
      from public.formateurs_invitations i), '[]'::jsonb),
    -- Où en sont les personnes invitées (les comptes plus anciens n'ont pas suivi ce parcours).
    'parcours', coalesce((
      select jsonb_object_agg(a.compte_id, public.accueil_etapes(a.compte_id))
      from public.formateurs_accueil a where a.invite_le is not null), '{}'::jsonb),
    -- Personnes invitées dont l'adresse n'est sur aucune fiche Notion : ni agenda, ni jours pour elles.
    'sans_fiche', coalesce((
      select jsonb_agg(a.compte_id)
      from public.formateurs_accueil a join public.formateurs c on c.id = a.compte_id
      where a.invite_le is not null and c.actif and cardinality(public.suivi_fiches_du_compte(c.id)) = 0), '[]'::jsonb));
end $$;
