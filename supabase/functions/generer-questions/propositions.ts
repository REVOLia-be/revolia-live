// Contrôle du contenu d'un exercice proposé par Claude. Fonction pure.

import { DUREE_EXERCICE, estExercice, validerExercice, type Exercice, type TypeExercice } from './exercices.ts'

export const DUREE_PAR_DEFAUT = (type: unknown) => (estExercice(type) ? DUREE_EXERCICE[type] : 30)

/**
 * `brut` peut porter les champs de tous les types (schéma de sortie de Claude) : on ne garde que
 * ceux du type demandé. Renvoie le contenu au format de `questions.exercice`, ou null si inutilisable.
 */
export function exercicePropose(type: TypeExercice, brut: unknown): Exercice | null {
  if (!brut || typeof brut !== 'object') return null
  const e = brut as Record<string, unknown>
  const champs: Record<TypeExercice, string[]> = {
    trous: ['texte', 'intrus'],
    relier: ['paires'],
    classer: ['cases', 'cartes'],
    erreur: ['source', 'passages'],
    ordre: ['etapes'],
    estimer: ['valeur', 'min', 'max', 'unite', 'marge'],
  }
  const utile = Object.fromEntries(champs[type].map((c) => [c, e[c]]))
  const exercice = validerExercice(type, utile).exercice
  if (!exercice) return null
  // Plus strict que la base : une case sans aucune carte serait déroutante.
  if ('cartes' in exercice && exercice.cases.some((_, i) => !exercice.cartes.some((c) => c.case === i))) return null
  return exercice
}
