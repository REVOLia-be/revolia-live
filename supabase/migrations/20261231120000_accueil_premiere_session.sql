-- =============================================================================
-- REVOLia Live — « Bien démarrer » : trois étapes jusqu'à la première session
-- =============================================================================
-- Plan validé par JF le 26/12/2026. Voir docs/SPEC-ACCUEIL-FORMATEURS.md.
--   * nouvelle étape « répétition » : une session de SA présentation, avec au moins un téléphone, menée jusqu'au bout ;
--   * « première présentation » : un titre donné, et trois questions à soi ou des slides ;
--   * les questions des démonstrations sont listées à un seul endroit (question_de_demonstration).
-- formateur_accueil : seule la répétition est ajoutée. À appliquer AVANT la mise en ligne du site.
-- =============================================================================

alter table public.formateurs_accueil add column repetition_le timestamptz;

-- Énoncés des démonstrations (src/lib/demonstrations.ts, à changer en même temps). Les trois premiers ont servi
-- jusqu'au 26/12/2026 : ils restent, pour les démonstrations déjà créées.
create function public.question_de_demonstration(p_enonce text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_enonce, '') in (
    'Que veut dire « IA » ?', 'Qu''est-ce qu''un « prompt » ?', 'Quelle bonne habitude avoir avec une réponse de l''IA ?',
    'Comment te sens-tu face à l''IA ?', 'Complète ces deux conseils pour bien parler à une IA', 'Une IA a résumé ces notes : trouve l''erreur',
    'Relie chaque mot à ce qu''il veut dire', 'À confier à l''IA, ou à garder pour toi ?',
    'Remets dans l''ordre une bonne façon d''utiliser l''IA', 'Combien de minutes y a-t-il dans une journée ?')
$$;
revoke execute on function public.question_de_demonstration(text) from public, anon, authenticated;

create or replace function public.accueil_etapes(p_compte uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'profil', a.profil_le is not null,
    'essai', a.essai_le is not null or exists (
      select 1 from public.sessions s where s.formateur_id = c.id and s.etat = 'terminee'
        and exists (select 1 from public.participants p where p.session_id = s.id)),
    -- « Sans titre » : brouillon ou modèle à peine ouvert. Donner un titre et enregistrer suffit.
    'quiz', a.quiz_le is not null or exists (
      select 1 from public.quiz z where z.formateur_id = c.id and z.titre <> 'Sans titre' and (
        exists (select 1 from public.supports u where u.quiz_id = z.id)
        or (select count(*) from public.questions q where q.quiz_id = z.id and not public.question_de_demonstration(q.enonce)) >= 3)),
    'repetition', a.repetition_le is not null or exists (
      select 1 from public.sessions s where s.formateur_id = c.id and s.etat = 'terminee'
        and exists (select 1 from public.participants p where p.session_id = s.id)
        and (exists (select 1 from public.supports_session u where u.session_id = s.id)
          or exists (select 1 from public.questions_session q where q.session_id = s.id and not public.question_de_demonstration(q.enonce)))),
    'agenda', a.agenda_le is not null or exists (
      select 1 from public.suivi_agendas g where g.compte_id = c.id and g.derniere_lecture_le is not null),
    'jours', a.jours_le is not null or exists (
      select 1 from public.suivi_disponibilites d where d.compte_id = c.id))
  from public.formateurs c left join public.formateurs_accueil a on a.compte_id = c.id
  where c.id = p_compte
$$;

create or replace function public.formateur_accueil()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_compte uuid := public.suivi_compte_connecte();
  e        jsonb := public.accueil_etapes(v_compte);
begin
  insert into public.formateurs_accueil as a (compte_id, essai_le, quiz_le, repetition_le, agenda_le, jours_le)
  values (v_compte, case when (e->>'essai')::boolean then now() end, case when (e->>'quiz')::boolean then now() end,
          case when (e->>'repetition')::boolean then now() end,
          case when (e->>'agenda')::boolean then now() end, case when (e->>'jours')::boolean then now() end)
  on conflict (compte_id) do update set
    essai_le = coalesce(a.essai_le, excluded.essai_le), quiz_le = coalesce(a.quiz_le, excluded.quiz_le),
    repetition_le = coalesce(a.repetition_le, excluded.repetition_le),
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
