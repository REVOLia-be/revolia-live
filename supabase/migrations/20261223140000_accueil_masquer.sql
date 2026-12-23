-- =============================================================================
-- REVOLia Live — « Bien démarrer » : ne plus afficher, puis remettre
-- =============================================================================
-- Demande de JF du 23/12/2026. Le choix est gardé avec le compte : il suit la personne d'un appareil à l'autre.
-- Il se règle sur la page « Bien démarrer » (parcours fini) et dans « Préférences » (à tout moment).
-- formateur_accueil : seul « masque » est ajouté.
-- =============================================================================

alter table public.formateurs_accueil add column masque_le timestamptz;

create or replace function public.formateur_accueil()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_compte uuid := public.suivi_compte_connecte();
  e        jsonb := public.accueil_etapes(v_compte);
begin
  insert into public.formateurs_accueil as a (compte_id, essai_le, quiz_le, agenda_le, jours_le)
  values (v_compte, case when (e->>'essai')::boolean then now() end, case when (e->>'quiz')::boolean then now() end,
          case when (e->>'agenda')::boolean then now() end, case when (e->>'jours')::boolean then now() end)
  on conflict (compte_id) do update set
    essai_le = coalesce(a.essai_le, excluded.essai_le), quiz_le = coalesce(a.quiz_le, excluded.quiz_le),
    agenda_le = coalesce(a.agenda_le, excluded.agenda_le), jours_le = coalesce(a.jours_le, excluded.jours_le);
  return (
    select jsonb_build_object(
      'nom', c.nom,
      'email', c.email,
      'invite', a.invite_le is not null,
      'masque', a.masque_le is not null,
      'relie', cardinality(public.suivi_fiches_du_compte(v_compte)) > 0,
      -- Adresse créée mais pas encore lue par l'agenda : la page le dit, au lieu de laisser croire à un oubli.
      'agenda_en_attente', not (e->>'agenda')::boolean and exists (
        select 1 from public.suivi_agendas g where g.compte_id = v_compte and public.suivi_agenda_actif(g)),
      'etapes', e)
    from public.formateurs c join public.formateurs_accueil a on a.compte_id = c.id
    where c.id = v_compte);
end $$;

create or replace function public.formateur_afficher_accueil(p_afficher boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_compte uuid := public.suivi_compte_connecte();
  v_masque timestamptz := case when coalesce(p_afficher, true) then null else now() end;
begin
  insert into public.formateurs_accueil (compte_id, masque_le) values (v_compte, v_masque)
  on conflict (compte_id) do update set masque_le = excluded.masque_le;
end $$;

revoke execute on function public.formateur_afficher_accueil(boolean) from public, anon;
grant execute on function public.formateur_afficher_accueil(boolean) to authenticated;
