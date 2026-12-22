-- Supabase refuse un UPDATE ou un DELETE sans « where » lancé depuis l'application (extension
-- safeupdate, absente d'un Postgres local). On relit donc le texte de toutes les fonctions.
do $$
declare
  fautives text;
begin
  select string_agg(distinct p.proname, ', ') into fautives
  from pg_proc p
  cross join lateral regexp_split_to_table(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), ';') i
  where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
    and i ~* '\m(update\s+(public|pg_temp)\.|delete\s+from\s)' and i !~* '\mwhere\M';
  if fautives is not null then
    raise exception 'UPDATE ou DELETE sans where, refusé en ligne par Supabase : %', fautives;
  end if;
end $$;
