# Chartes graphiques (autres centres de formation) — spécification

Validé par JF le 5/12/2026 (maquettes : scratchpad `chartes/`, exemple CEFORA). Contrat entre base, interface et connecteur.
Migration : `supabase/migrations/20261205000023_chartes.sql` ; tests : `supabase/tests/90_chartes.sql`.

## Principe
- L'admin crée des chartes (console, onglet « Chartes »). REVOLia est la charte intégrée par défaut (pas une ligne en base : `quiz.charte_id = null` = REVOLia), non modifiable.
- Une charte = nom, adresse aux participants (`tu`/`vous`), 4 couleurs, 2 logos (fond clair / fond foncé, un seul suffit), polices titres + texte (liste hébergée OU fichiers importés), graisse des titres.
- L'admin attribue chaque charte à des formateurs. Le formateur choisit, dans l'éditeur, la charte du quiz parmi celles qui lui sont attribuées (l'admin : toutes). Le connecteur MCP peut lister et choisir (jamais créer).
- S'applique UNIQUEMENT à l'écran projeté et aux téléphones des participants (rejoindre, jouer, écran « pas commencé »). Aucune mention REVOLia sur ces écrans quand une autre charte est choisie. Interface formateur, console, rapport email/page rapport et page newsletter : REVOLia. Adresse affichée sous le QR : inchangée (quiz.revolia.be).
- Figée au lancement : `lancer_session` copie la charte dans `sessions.charte` (jsonb). Modifier/supprimer une charte ne change pas une session déjà lancée.
- Pas de réglage des coins (arrondis de l'application conservés).

## Données
- `chartes` : `id` uuid, `nom` text 1-60 unique, `adresse` text ∈ {tu, vous} défaut 'tu', `couleur_principale`, `couleur_foncee`, `couleur_accent`, `couleur_fond` (text, `^#[0-9a-fA-F]{6}$`), `logo_clair` text null, `logo_fonce` text null (chemins dans le bucket `chartes` : `<uuid charte>/<uuid>.(svg|png)`), `police_titres` jsonb, `police_texte` jsonb, `graisse_titres` smallint ∈ {300,400,500,600,700,800,900} défaut 400, `cree_le`, `maj_le`.
  - police : `{"source":"liste","famille":"Rubik"}` (famille ∈ liste hébergée : Poppins, Rubik, Montserrat, Lato, Open Sans, Nunito, Source Sans 3, Merriweather) ou `{"source":"fichiers","famille":"<nom libre ≤ 60>","fichiers":[{"chemin":"<uuid charte>/<uuid>.(woff2|ttf|otf)","graisse":400,"style":"normal"}]}` (1-8 fichiers, droit d'usage web confirmé par l'admin : `"droit_web": true` obligatoire).
- `chartes_formateurs` : (`charte_id` → chartes cascade, `formateur_id` → formateurs cascade), pk composite.
- `quiz.charte_id` uuid null → chartes on delete set null. Contrôle (trigger) : à l'insertion/modification de `charte_id` non nul, le propriétaire du quiz doit avoir la charte attribuée, ou l'appelant être admin ; sinon « Cette charte graphique ne t'est pas attribuée. ». La duplication côté appli copie `charte_id`.
- `sessions.charte` jsonb null (copie figée) : `{nom, adresse, couleurs:{principale,foncee,accent,fond}, logo_clair, logo_fonce (URL publiques complètes du bucket ou null), police_titres, police_texte (avec URL publiques des fichiers), graisse_titres}`. null = REVOLia.
- Stockage : bucket PUBLIC `chartes` (2 Mo max ; svg, png, woff2, ttf, otf), écriture/suppression réservées aux admins (politiques storage via `est_admin()`), lecture publique.
- RLS : `chartes` lisible par admin et par les formateurs actifs à qui elle est attribuée ; écriture admin seulement (politiques ou RPC). `chartes_formateurs` : admin (tout), formateur (lire ses lignes).

## RPC
- `admin_lister_chartes()` → [{id, nom, adresse, couleurs…, logos, polices, graisse_titres, formateurs:[uuid], nb_quiz}].
- `admin_enregistrer_charte(p_id uuid null, p_donnees jsonb)` → id (création si null ; validation complète, messages en français).
- `admin_supprimer_charte(p_id)` (les quiz repassent en REVOLia ; sessions inchangées).
- `admin_attribuer_charte(p_charte, p_formateurs uuid[])` (remplace la liste).
- `mes_chartes()` → chartes accessibles au formateur connecté (admin : toutes) : [{id, nom, adresse, couleurs, logo_clair_url, logo_fonce_url, police_titres, police_texte, graisse_titres}] (pour l'éditeur et le connecteur).
- `lancer_session` : copie la charte du quiz dans `sessions.charte`.
- `etat_session` : ajoute `charte` (= sessions.charte, null pour REVOLia) pour TOUS (formateur et participants).
- `infos_session(p_code)` : ajoute `charte` (pour habiller la page Rejoindre avant inscription) ; si le quiz n'a pas commencé (session absente) mais qu'un quiz porte ce code : l'erreur actuelle reste, et une RPC `charte_par_code(p_code)` (anon + authenticated) renvoie la charte du quiz (copie au format session) pour habiller l'écran « pas commencé ».

## Interface
- `src/lib/adresse.tsx` (existe) : `FournisseurAdresse`, `useTexte()` → `t(tu, vous)`. TOUS les textes visibles des participants (téléphone) et de la salle (écran projeté, hors boutons du formateur) passent par `t()`. Interface formateur : toujours tutoiement.
- `src/lib/charte.ts` + composant `HabillageCharte` : applique une charte de session à un sous-arbre : variables CSS `--couleur-vert` ← principale, `--couleur-vert-fonce` ← foncée, `--couleur-vert-clair` ← accent, `--couleur-bleu-violet` ← fond, et REDÉCLARE sur ce même élément toutes les variables dérivées (`color-mix(...)` de theme.css), car une variable dérivée déclarée sur :root ne se recalcule pas ailleurs ; polices : injection de `@font-face` (fichiers hébergés `public/fonts/` pour la liste, URL du bucket pour les fichiers), `--police-titre`/`--police-texte`, graisse des titres (variable `--graisse-titre`, défaut 400) ; logos : composant `LogoMarque` choisit logo clair/foncé de la charte (un seul fourni → posé sur une pastille de couleur lisible), sinon REVOLia.
- Adaptation automatique (écran projeté) : si contraste(principale, fond) < 3:1, les éléments de mise en valeur projetés (boutons du formateur, barres, badge « Bonne réponse », jauge) utilisent l'accent, avec un texte posé dessus en couleur de fond (variable `--couleur-sur-vert`, défaut blanc). Téléphone inchangé (fond blanc).
- Mode clair de l'écran projeté (défaut depuis le 08/12/2026, voir CLAUDE.md « Charte ») : `src/lib/projection.ts` calcule pour chaque charte fond = 5 % de la principale sur blanc, texte = la plus foncée de « fond »/« foncée », accent = « foncée » si ≥ 7:1, contours/barres = principale si ≥ 3:1 ; toute couleur insuffisante est foncée juste assez pour 7:1. HabillageCharte pose ces valeurs en `--charte-projete-*`. Les contrôles du mode foncé (texte blanc et accent sur le fond) exigent 7:1.
- Console admin : onglet « Chartes » fidèle à `admin-chartes.html` (liste, fiche : nom + tu/vous, 4 couleurs avec champ hex + sélecteur, contrôle de lisibilité en direct avec ratios WCAG et suggestion, logos (import SVG/PNG ≤ 2 Mo), polices (liste ou import + case droit web), graisse des titres, aperçu en direct projeté + téléphone, attribution aux formateurs, Enregistrer/Annuler/Supprimer avec confirmation).
- Éditeur de quiz : bloc « Charte graphique » fidèle à `editeur-quiz.html` (REVOLia + chartes attribuées, mini aperçu, mention « figée au lancement »). Mes présentations : petit nom de charte sur la carte si ≠ REVOLia.
- Polices de la liste : fichiers woff2 latin (400, 500, 700 ; 300 et 900 si disponibles) dans `public/fonts/` (sources libres, ex. paquets npm @fontsource ; licence OFL), jamais chargées depuis Google.

## Connecteur MCP
- Nouvel outil lecture `lister_chartes` (nom, id, adresse, couleurs) = `mes_chartes`.
- `creer_quiz` / `modifier_quiz` : paramètre facultatif `charte` (nom exact ou id ; `"REVOLia"` ou null = défaut), refus clair si non attribuée. `lire_quiz` / `lister_mes_quiz` : renvoient `charte` (nom).

## Hors périmètre
Coins, rapport email aux couleurs du centre, domaine personnalisé, motifs graphiques (flèches CEFORA).
