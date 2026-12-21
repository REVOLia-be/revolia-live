-- À exécuter UNE fois en production (éditeur SQL de Supabase), après le déploiement de la
-- fonction Edge `suivi-emails` (sans vérification JWT) et la migration suivi_emails.
-- Toutes les 15 minutes (décalé de 5 minutes sur la synchro Notion) : préparation des emails
-- du suivi client, puis envoi de ceux dont l'heure est venue. Réutilise le secret de la synchro
-- (déjà rangé dans le coffre Vault sous « suivi_synchro_secret »).

select vault.create_secret('https://igwnzxyraxxyaprdkkvu.supabase.co/functions/v1/suivi-emails', 'suivi_emails_url');

select cron.schedule(
  'revolia-live-suivi-emails',
  '5,20,35,50 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'suivi_emails_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-synchro-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'suivi_synchro_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
  $$
);

-- Réglages de départ (adresses jamais écrites dans le dépôt) : à faire dans la console,
-- onglet « Suivi clients », « Réglages des emails ».
-- Pour arrêter les emails : select cron.unschedule('revolia-live-suivi-emails');
