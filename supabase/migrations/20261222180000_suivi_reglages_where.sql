-- REVOLia Live — Suivi client : « Enregistrer » des réglages des emails était refusé en ligne.
-- Supabase refuse, par sécurité, toute modification sans condition « where » demandée depuis
-- l'application (« UPDATE requires a WHERE clause »). La table n'a qu'une ligne : on la désigne.
create or replace function public.suivi_admin_regler_emails(p_repondre_a text, p_copie_cachee text, p_signature text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  ra text := nullif(lower(btrim(coalesce(p_repondre_a, ''))), '');
  cc text := nullif(lower(btrim(coalesce(p_copie_cachee, ''))), '');
begin
  perform public.suivi_exiger_admin();
  if ra is not null and ra !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'L''adresse pour les réponses n''est pas valide.' using errcode = '22023';
  end if;
  if cc is not null and cc !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'L''adresse de copie cachée n''est pas valide.' using errcode = '22023';
  end if;
  update public.suivi_reglages set repondre_a = ra, copie_cachee = cc,
    signature = coalesce(nullif(btrim(left(coalesce(p_signature, ''), 200)), ''), 'REVOLia'), maj_le = now()
  where id;
end $$;
