-- Aucun message montré à l'écran ne parle encore de « quiz » (tables, colonnes et commentaires ne comptent pas).
select test.verifier(not exists (
  select 1 from pg_proc p, regexp_matches(p.prosrc, $r$raise exception '((?:[^']|'')*)'$r$, 'gi') m
   where p.pronamespace = 'public'::regnamespace and m[1] ~* '\mquiz\M'), 'plus de « quiz » dans les messages d''erreur');
select test.verifier((select prosrc like '%Cette personne pourra créer des présentations et voir ses séances.%' from pg_proc
   where pronamespace = 'public'::regnamespace and proname = 'admin_ia_demander'), 'demande d''invitation : « présentations »');
