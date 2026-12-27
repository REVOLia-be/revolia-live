// Avancer et reculer dans un déroulé de slides et de questions, sans écran ni réseau (testé par scripts/test-diapos.mjs).
//
// La session ne change pas : elle est toujours à « attente », « question », « résultats » ou « bilan ».
// Une slide se montre PAR-DESSUS l'attente ou des résultats ; revenir en arrière ne touche donc à aucune réponse.

export interface DiapoSession {
  cle: string
  titre: string
  notes: string
  pas: number
  /** Numéro de la question qui précède (0 = avant la première). */
  apres: number
}

/** « prets » : écran « Prêts ? » avant la question `avant`, quand on vient de l'accueil ou d'une slide. */
export type Position = { genre: 'diapo'; cle: string; pas: number } | { genre: 'prets'; avant: number }

export type Mouvement =
  /** Montrer une slide ou l'écran « Prêts ? ». */
  | { type: 'montrer'; position: Position }
  /** Revenir à ce que montre la session : l'accueil ou les résultats de la question en cours. */
  | { type: 'etape' }
  /** Jamais posée : la question s'ouvre. Déjà posée : ses résultats, sans rien effacer. */
  | { type: 'question'; numero: number; ouvre: boolean }
  | { type: 'bilan' }

export interface Contexte {
  etat: 'attente' | 'resultats'
  /** Numéro de la question dont la session montre les résultats (0 = accueil). */
  courante: number
  nbQuestions: number
  posees: ReadonlySet<number>
  diapos: DiapoSession[]
}

const bloc = (c: Contexte, k: number) => c.diapos.filter((d) => d.apres === k)

function versQuestion(c: Contexte, n: number): Mouvement {
  if (n > c.nbQuestions) return { type: 'bilan' }
  if (c.etat === 'resultats' && n === c.courante) return { type: 'etape' }
  if (c.posees.has(n)) return { type: 'question', numero: n, ouvre: false }
  return { type: 'montrer', position: { genre: 'prets', avant: n } }
}

const debut = (d: DiapoSession): Mouvement => ({ type: 'montrer', position: { genre: 'diapo', cle: d.cle, pas: 0 } })
const fin = (d: DiapoSession): Mouvement => ({ type: 'montrer', position: { genre: 'diapo', cle: d.cle, pas: d.pas } })

export function suivant(c: Contexte, position: Position | null): Mouvement {
  if (position?.genre === 'prets') return { type: 'question', numero: position.avant, ouvre: !c.posees.has(position.avant) }
  if (position) {
    const i = c.diapos.findIndex((d) => d.cle === position.cle)
    const d = c.diapos[i]
    if (d && position.pas < d.pas) return { type: 'montrer', position: { ...position, pas: position.pas + 1 } }
    const apres = c.diapos[i + 1]
    if (d && apres?.apres === d.apres) return debut(apres)
    return versQuestion(c, (d?.apres ?? c.courante) + 1)
  }
  const premiere = bloc(c, c.courante)[0]
  if (premiere) return debut(premiere)
  const suite = versQuestion(c, c.courante + 1)
  // Deux questions qui se suivent : la salle a déjà son téléphone en main, la suivante s'ouvre sans « Prêts ? ».
  if (c.courante > 0 && suite.type === 'montrer') return { type: 'question', numero: c.courante + 1, ouvre: true }
  return suite
}

/** Fin de ce qui précède la question `n` : la dernière slide du bloc, sinon la question d'avant. */
function avantQuestion(c: Contexte, n: number): Mouvement | null {
  const b = bloc(c, n - 1)
  if (b.length > 0) return fin(b[b.length - 1])
  if (n > 1) return versQuestion(c, n - 1)
  return c.etat === 'attente' ? { type: 'etape' } : null
}

export function precedent(c: Contexte, position: Position | null): Mouvement | null {
  if (position?.genre === 'prets') return avantQuestion(c, position.avant)
  if (position) {
    const i = c.diapos.findIndex((d) => d.cle === position.cle)
    const d = c.diapos[i]
    if (!d) return null
    if (position.pas > 0) return { type: 'montrer', position: { ...position, pas: position.pas - 1 } }
    const avant = c.diapos[i - 1]
    if (avant?.apres === d.apres) return fin(avant)
    if (d.apres > 0) return versQuestion(c, d.apres)
    return c.etat === 'attente' ? { type: 'etape' } : null
  }
  return c.courante > 0 ? avantQuestion(c, c.courante) : null
}
