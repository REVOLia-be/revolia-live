# synchro-notion

Copie la base Notion « Commandes » dans le suivi client (voir `docs/SPEC-SUIVI-CLIENT.md`). Lecture seule dans Notion.

- `notion.ts` : conversion d'une page Notion en ligne simple (sans réseau). Tests : `node --experimental-strip-types scripts/test-synchro-notion.mjs`.
- `index.ts` : lit les commandes dont la date est dans les 30 derniers jours ou à venir, puis les pages reliées (organismes, contacts, séquences), et confie le tout à la fonction SQL `suivi_importer` (qui compare, tient le journal et masque ce qui a disparu).
- Appelée toutes les 15 minutes par pg_cron (`supabase/deploiement/planifier_synchro_notion.sql`, en-tête `x-synchro-secret`) et par le bouton « Synchroniser maintenant » de la console (administrateur connecté).
- Seuls titre, statut, dates et heures, lieu, modalité, nombre de participants, numéro de bon de commande, inscriptions, organisme, contact (nom + email), séquence et lien de réunion sortent de Notion. De la base « Formateurs » : nom et email, pour les rappels (jamais montrés au client). Jamais les montants, coûts ou factures. Le lien de réunion (champ « url Zoom », sinon « url revolia campus », sinon une adresse dans « Lieu ») ne va qu'aux participants inscrits ; le lien d'animateur est refusé.

## Secrets (Supabase, Edge Functions, Secrets)

| Nom | Rôle |
|---|---|
| `NOTION_TOKEN` | jeton d'une intégration Notion interne : « Read content », plus « Insert content » et « Update content » pour la fonction `suivi-contacts`, qui partage ce jeton (`synchro-notion` ne fait que lire) |
| `NOTION_SOURCE_COMMANDES` | identifiant de la source de données « Commandes » (collection) |
| `SYNCHRO_SECRET` | longue chaîne aléatoire, la même que dans le coffre (`suivi_synchro_secret`) |

L'intégration Notion doit avoir accès aux bases « Commandes », « Organismes de formation », « Contacts », « Séquences » et « Formateurs » (menu ••• de chaque base → Connexions).

`SUPABASE_URL`, `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis automatiquement. La clé service_role reste côté serveur : elle sert uniquement à appeler `suivi_importer` et `suivi_noter_echec`.

## Déploiement

```
supabase functions deploy synchro-notion --no-verify-jwt
```

Puis, une fois, `supabase/deploiement/planifier_synchro_notion.sql` dans l'éditeur SQL.
