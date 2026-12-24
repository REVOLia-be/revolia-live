-- Imitation minimale de Supabase pour tester les migrations en local (PAS pour la production).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key, email text, is_anonymous boolean not null default false,
                         created_at timestamptz not null default now(), email_confirmed_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
-- Le contenu du jeton. « request.jwt.claims » comme en ligne ; les tests y mettent client_id pour jouer une application connectée.
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
