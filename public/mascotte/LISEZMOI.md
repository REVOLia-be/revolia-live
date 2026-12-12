# Mascotte REVOLia — fichiers web

**Statut : PROVISOIRE.** Ces images ne sont pas les fichiers définitifs de la mascotte.

- Source : 9 déclinaisons du caméléon vert fournies par JF le 12/12/2026 (images générées, 2048 × 2048, fond déjà transparent),
  d'après la planche `mascotte-revolia-planche-reference.webp` (ligne verte).
- Traitement : nettoyage des pixels presque transparents (alpha < 24), recadrage commun à toutes les expressions
  (même échelle, même position), export WebP en 160, 320 et 640 px de large. Aucune retouche du dessin.
- Écartée : la déclinaison `ixuodyixuodyixuo` (trait blanc parasite sur les pattes avant).

| Fichier | Image d'origine | Usage dans l'application |
|---|---|---|
| `mascotte-verte-neutre-*.webp` | `4dds8r4dds8r4dds` | (réserve) |
| `mascotte-verte-bienvenue-*.webp` | `o0c8lmo0c8lmo0c8` | Rejoindre, salle d'attente, écran d'accueil projeté |
| `mascotte-verte-attente-*.webp` | `r097xtr097xtr097` | Réponse envoyée, quiz pas encore commencé |
| `mascotte-verte-reflexion-*.webp` | `jb6t1ijb6t1ijb6t` | Problème de connexion / quiz introuvable |
| `mascotte-verte-bravo-*.webp` | `bfp3v4bfp3v4bfp3` | Bonne réponse, après la révélation |
| `mascotte-verte-encouragement-*.webp` | `axqc76axqc76axqc` | Réponse à retravailler, temps écoulé |
| `mascotte-verte-clin-oeil-*.webp` | `a87t0qa87t0qa87t` | Bloc « Pourquoi ? » |
| `mascotte-verte-celebration-*.webp` | `2c6f5s2c6f5s2c6f` | Fin du quiz (téléphone et écran projeté) |

## Remplacer par les fichiers définitifs

1. Exporter chaque expression en PNG transparent (canevas carré commun, voir `PROMPTS_NANO_BANANA.md`).
2. Produire les trois largeurs (160, 320, 640 px) en WebP **avec le même recadrage pour toutes les expressions**.
3. Écraser les fichiers de ce dossier en gardant exactement les mêmes noms. Aucun code à modifier.
4. Si la proportion du canevas change, mettre à jour `RATIO` dans `src/composants/Mascotte.tsx`.

La mascotte ne s'affiche jamais sous une charte partenaire (CEFORA…).
