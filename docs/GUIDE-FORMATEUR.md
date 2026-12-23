# Guide du formateur

Le guide vit dans Notion (« Guide du formateur REVOLia Live »), à part de la documentation interne : il ne contient ni information d'administration, ni donnée de client. Chaque page traite une seule tâche.

**Règle de JF (23/12/2026) : la documentation suit la conception.** Toute évolution d'un écran ci-dessous met à jour la page du guide et ses captures dans le même chantier.

## Quel écran, quelle page

| Page du guide | Écrans et fichiers concernés | Captures (série) |
|---|---|---|
| Sommaire et premiers pas | Connexion, Bien démarrer, Préférences : `ConnexionFormateur`, `BienDemarrer`, `Preferences` | `debut` |
| 1. Créer un quiz | Mes quiz, éditeur : `MesQuiz`, `EditionQuiz`, `composants/edition/` | `quiz` |
| 2. Proposer des questions avec l'IA | `PanneauPropositions` | `ia` |
| 3. Relier Claude ou ChatGPT | `Connexions`, `ConsentementOAuth`, fonction `mcp` | `connecteur` |
| 4. Lancer et animer une session | `PanneauLancement`, `Regie`, `Projection`, `Jouer`, `lib/pilotageSession.ts` | `animer` |
| 5. Préparer et animer un atelier | `EditeurAtelier`, `SuiviAtelier`, `composants/atelier/` | `atelier` |
| 6. Retrouver et exporter les résultats | `MesSessions`, `lib/exporter.ts` | `resultats` |
| 7. Mon planning, mon agenda et mes jours | `MonPlanning`, `FenetreAgenda` | `planning` |
| 8. Check-list et dépannage | `Rejoindre`, bandeaux de reconnexion, `Regie` | `depannage` (faites avec `animer`) |

Les adresses des pages, une fois publiées, se trouvent dans un seul fichier : `src/lib/guide.ts`. Tant qu'une adresse y est vide, le lien « Aide » correspondant ne s'affiche pas.

## Refaire les captures

Elles viennent d'une base locale et de données fictives (`scripts/guide/exemple.sql`), jamais de la production. Les besoins sont décrits en tête de `scripts/guide/refaire.sh`.

```
OUTILS=… POSTGREST=… scripts/guide/refaire.sh          # toutes
OUTILS=… POSTGREST=… scripts/guide/refaire.sh quiz     # une seule série
python3 scripts/guide/reduire.py /tmp/guide-captures   # allège et range dans docs/guide-formateur/captures
```

Regarder chaque image avant de remplacer celle de la page Notion. La série `atelier` a besoin de la série `animer` pour ses vues en direct : en cas de doute, tout refaire.
