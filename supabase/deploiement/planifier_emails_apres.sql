-- À exécuter UNE fois en production (éditeur SQL de Supabase), après la migration apres_session et le
-- déploiement de la fonction Edge `apres-session` (sans vérification JWT).
-- Toutes les 15 minutes : envoie les exercices dont l'heure est venue. Réutilise le secret déjà rangé
-- dans le coffre Vault sous « suivi_synchro_secret ».

select vault.create_secret('https://igwnzxyraxxyaprdkkvu.supabase.co/functions/v1/apres-session', 'apres_session_url');

select cron.schedule(
  'revolia-live-apres-session',
  '10,25,40,55 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'apres_session_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-synchro-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'suivi_synchro_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
  $$
);

-- Pour arrêter tous les envois : select cron.unschedule('revolia-live-apres-session');
