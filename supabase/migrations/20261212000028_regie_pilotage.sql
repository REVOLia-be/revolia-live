-- =============================================================================
-- Régie formateur séparée de la projection (lot 2, 12/12/2026)
-- =============================================================================
-- Avec la régie, deux fenêtres (ou deux ordinateurs du même formateur) peuvent piloter la même session.
-- Un double clic, une requête lente ou une commande partie d'un écran en retard ne doit jamais
-- faire sauter une question de plus.
--
-- `piloter_session` enveloppe les commandes EXISTANTES, sans en changer une seule ligne :
--   1. il vérifie que l'appelant anime la session (mêmes règles qu'avant) ;
--   2. il verrouille la ligne de la session (deux commandes simultanées passent l'une après l'autre) ;
--   3. il compare l'étape vue par l'écran qui a cliqué (« etat:id_question ») à l'étape réelle :
--      si la session a déjà avancé, il refuse (code 55000, indice « etape_depassee ») et ne change rien ;
--      (pas le code 40001 : PostgREST rejoue automatiquement les transactions qui échouent avec ce code) ;
--   4. il appelle la fonction métier habituelle.
-- Les anciennes fonctions restent disponibles et inchangées (rien ne change pour le MCP ni pour un ancien onglet).
-- Aucune donnée ni table n'est modifiée par cette migration.

create or replace function public.etape_session(s public.sessions)
returns text language sql immutable set search_path = '' as $$
  select s.etat || ':' || coalesce(s.question_courante_id::text, '')
$$;

create or replace function public.piloter_session(p_session uuid, p_commande text, p_etape text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.sessions := public.verifier_animateur(p_session);   -- refuse si l'appelant n'anime pas la session
begin
  -- Verrou : une deuxième commande attend la fin de la première, puis voit l'étape à jour.
  select * into s from public.sessions where id = s.id for update;

  if p_etape is not null and p_etape <> public.etape_session(s) then
    raise exception 'La session a déjà avancé depuis un autre écran : rien n''a été changé.'
      using errcode = '55000', hint = 'etape_depassee';
  end if;

  case p_commande
    when 'ouvrir_question'             then return public.ouvrir_question(s.id);
    when 'fermer_question'             then return public.fermer_question(s.id);
    when 'passer_au_bilan'             then return public.passer_au_bilan(s.id);
    when 'terminer_session'            then return public.terminer_session(s.id);
    when 'revenir_question_precedente' then return public.revenir_question_precedente(s.id);
    when 'afficher_classement'         then return public.afficher_classement(s.id, true);
    when 'masquer_classement'          then return public.afficher_classement(s.id, false);
    else
      raise exception 'Commande inconnue.' using errcode = '22023';
  end case;
end $$;

revoke execute on function public.piloter_session(uuid, text, text), public.etape_session(public.sessions) from public, anon;
grant execute on function public.piloter_session(uuid, text, text) to authenticated;
