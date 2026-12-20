-- À exécuter UNE fois en production (éditeur SQL de Supabase), après le déploiement de la
-- fonction Edge `synchro-notion` et la création du secret SYNCHRO_SECRET.
-- Planifie la copie de Notion « Commandes » toutes les 15 minutes (pg_cron + pg_net).
-- Le secret n'est jamais écrit dans le dépôt : remplace <SECRET> par la valeur de SYNCHRO_SECRET
-- au moment de l'exécution ; il est rangé dans le coffre (Vault) de Supabase.

create extension if not exists pg_net;

select vault.create_secret('https://igwnzxyraxxyaprdkkvu.supabase.co/functions/v1/synchro-notion', 'suivi_synchro_url');
select vault.create_secret('<SECRET>', 'suivi_synchro_secret');

select cron.schedule(
  'revolia-live-suivi-synchro',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'suivi_synchro_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-synchro-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'suivi_synchro_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000)
  $$
);

-- Pour arrêter la synchronisation : select cron.unschedule('revolia-live-suivi-synchro');
