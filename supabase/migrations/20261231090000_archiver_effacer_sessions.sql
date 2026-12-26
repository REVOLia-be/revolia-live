-- =============================================================================
-- « Mes sessions » : archiver (tout formateur) et effacer (administrateurs). Décision de JF, 26/12/2026.
-- =============================================================================
-- Archiver range une session terminée hors de la liste, sans rien effacer : c'est réversible.
-- Ne pas confondre avec `archiver_session`, nom historique de « Terminer la session ».
-- Une session archivée reste soumise à l'effacement automatique (`retention_jours`).
alter table public.sessions add column archivee_le timestamptz;

create or replace function public.ranger_session(p_session uuid, p_archivee boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.sessions := public.verifier_animateur(p_session);
begin
  if p_archivee and s.etat <> 'terminee' then
    raise exception 'Cette session est encore en cours : termine-la avant de l''archiver.' using errcode = '55000';
  end if;
  update public.sessions set archivee_le = case when p_archivee then coalesce(archivee_le, now()) end where id = s.id;
end $$;

-- Effacement définitif d'une de SES sessions, réservé aux administrateurs. Participants, réponses, mentions, rendus
-- d'atelier, idées et rapports demandés partent en cascade, comme lors de l'effacement automatique.
-- `journal_usage` (statistiques sans donnée personnelle) reste. est_admin() est faux pour une application connectée.
create or replace function public.effacer_session(p_session uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.sessions;
begin
  if not public.est_admin() then
    raise exception 'Seul un administrateur peut effacer une session.' using errcode = '42501';
  end if;
  s := public.verifier_animateur(p_session);
  if s.etat <> 'terminee' then
    raise exception 'Cette session est encore en cours : termine-la avant de l''effacer.' using errcode = '55000';
  end if;
  delete from public.sessions where id = s.id;
end $$;

revoke execute on function public.ranger_session(uuid, boolean), public.effacer_session(uuid) from public, anon;
grant execute on function public.ranger_session(uuid, boolean), public.effacer_session(uuid) to authenticated;
