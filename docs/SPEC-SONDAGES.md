# Sondages (sans bonne réponse)

Demande de JF du 08/12/2026 : deux nouveaux types de question.

| Type | Le participant… | Résultats |
|---|---|---|
| `sondage` | touche une seule proposition | répartition (nombre et % par proposition) |
| `sondage_multiple` | coche une ou plusieurs propositions, puis « Valider » | nombre de personnes ayant coché chaque proposition |

- 2 à 6 propositions, photos possibles (comme un QCM). Jamais de bonne réponse : ni juste ni faux, aucune proposition mise en avant.
- Jauge : 1 point par personne qui répond. Pas de célébration automatique (elle dépend d'un taux de réussite). Les mentions et le parcours « bonnes réponses aux QCM » ne comptent pas les sondages.
- Mode compétition : 100 points de participation, comme une échelle ou un nuage.
- Téléphone, après la question : « Merci ! +1 pour la salle » et le rappel de sa réponse.
- Éditeur : « Permettre plusieurs choix » / « Un seul choix par personne », et « Transformer en QCM / en sondage » (les propositions sont gardées).
- Le générateur à partir d'un PDF ne propose pas de sondages (pas de bonne réponse à tirer d'un document).
- Connecteur MCP (1.5.0, `max_reponses` des questions ouvertes depuis 1.6.0) : types `sondage` et `sondage_multiple` dans `ajouter_questions`, `creer_quiz`, `modifier_question` (sans `bonnes_reponses`).
- Base : migrations 26 (valeurs d'enum) et 27 (contraintes, `repondre`, `resultats_question`, `calculer_points_question`, `export_session`, `rapport_par_jeton`). Tests : `supabase/tests/97_sondages.sql`.
