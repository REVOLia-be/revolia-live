// Exercices (phrases à trous, relier, classer) : contrôle du contenu, sans rien lire ni écrire.
// Mêmes règles que la fonction SQL `exercice_valide` (migration 20261226090100_exercices.sql).
// Ce fichier existe à l'identique dans `mcp/` et `generer-questions/` (chaque fonction Edge se déploie
// seule) : toute modification se fait dans les deux.

export const TYPES_EXERCICE = ['trous', 'relier', 'classer'] as const
export type TypeExercice = (typeof TYPES_EXERCICE)[number]
export const estExercice = (t: unknown): t is TypeExercice => TYPES_EXERCICE.includes(t as TypeExercice)

/** Durée conseillée (secondes) quand aucune n'est donnée. */
export const DUREE_EXERCICE: Record<TypeExercice, number> = { trous: 60, relier: 60, classer: 90 }

export const LIMITES_EXERCICE = {
  texte: 500, // crochets compris
  trous: { min: 1, max: 5 },
  intrusMax: 2,
  mot: 40,
  paires: { min: 3, max: 5 },
  gauche: 40,
  droite: 80,
  cases: { min: 2, max: 3 },
  nomCase: 30,
  cartes: { min: 3, max: 8 },
  carte: 80,
} as const

export type Exercice =
  | { texte: string; intrus: string[] }
  | { paires: { gauche: string; droite: string }[] }
  | { cases: string[]; cartes: { texte: string; case: number }[] }

const CHAMPS: Record<TypeExercice, string[]> = { trous: ['texte', 'intrus'], relier: ['paires'], classer: ['cases', 'cartes'] }

const estObjet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const nettoye = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
// Longueur comptée comme la base (un emoji = 1 caractère).
const longueur = (t: string) => [...t].length
const doublons = (textes: string[]) => new Set(textes.map((t) => t.toLowerCase())).size !== textes.length

function controlerTextes(textes: string[], max: number, quoi: string, erreurs: string[]) {
  textes.forEach((t, i) => {
    if (!t) erreurs.push(`${quoi} ${i + 1} : texte vide ou absent.`)
    else if (longueur(t) > max) erreurs.push(`${quoi} ${i + 1} : ${longueur(t)} caractères, le maximum est ${max}. Raccourcis.`)
  })
}

const horsBornes = (n: number, b: { min: number; max: number }) => n < b.min || n > b.max

/** Contrôle le contenu d'un exercice. Renvoie le contenu nettoyé, ou la liste de tous les problèmes. */
export function validerExercice(type: TypeExercice, brut: unknown): { exercice?: Exercice; erreurs: string[] } {
  const L = LIMITES_EXERCICE
  const erreurs: string[] = []
  if (!estObjet(brut)) {
    return { erreurs: [`« exercice » est obligatoire pour le type « ${type} » (objet avec ${CHAMPS[type].map((c) => `« ${c} »`).join(' et ')}).`] }
  }
  const inconnus = Object.keys(brut).filter((c) => !CHAMPS[type].includes(c))
  if (inconnus.length) {
    erreurs.push(`« exercice » : champ(s) ${inconnus.map((c) => `« ${c} »`).join(', ')} sans objet pour le type « ${type} » (attendu : ${CHAMPS[type].join(', ')}).`)
  }

  let exercice: Exercice
  if (type === 'trous') {
    const trou = /\[([^\][]+)\]/g
    const texte = nettoye(brut.texte)
    const mots = [...texte.matchAll(trou)].map((m) => m[1].trim())
    const bruts = brut.intrus ?? []
    const intrus = Array.isArray(bruts) ? bruts.map(nettoye) : []
    if (!texte) erreurs.push('« exercice.texte » est obligatoire : la phrase, avec chaque mot à retrouver entre crochets, ex. « Un bon [prompt] donne du contexte. ».')
    if (longueur(texte) > L.texte) erreurs.push(`« exercice.texte » fait ${longueur(texte)} caractères, le maximum est ${L.texte}.`)
    if (/[\][]/.test(texte.replace(trou, ''))) erreurs.push('« exercice.texte » : les crochets sont mal placés (ils vont par paires, sans crochet à l\'intérieur, et jamais vides).')
    if (horsBornes(mots.length, L.trous)) erreurs.push(`« exercice.texte » doit avoir ${L.trous.min} à ${L.trous.max} mots entre crochets (il y en a ${mots.length}).`)
    if (!Array.isArray(bruts)) erreurs.push('« exercice.intrus » doit être une liste de mots (vide s\'il n\'y en a pas).')
    if (intrus.length > L.intrusMax) erreurs.push(`« exercice.intrus » : ${L.intrusMax} mots au maximum (il y en a ${intrus.length}).`)
    controlerTextes(mots, L.mot, 'mot entre crochets', erreurs)
    controlerTextes(intrus, L.mot, 'intrus', erreurs)
    const corrects = new Set(mots.map((t) => t.toLowerCase()))
    if (intrus.some((t) => corrects.has(t.toLowerCase()))) erreurs.push('Un intrus ne peut pas être un des mots entre crochets.')
    if (doublons(intrus)) erreurs.push('Deux intrus sont identiques.')
    if (mots.length >= 1 && new Set([...mots, ...intrus].map((t) => t.toLowerCase())).size < 2) {
      erreurs.push('Il faut au moins 2 étiquettes différentes : ajoute un intrus ou un autre mot à retrouver.')
    }
    exercice = { texte: texte.replace(trou, (_, mot: string) => `[${mot.trim()}]`), intrus }
  } else if (type === 'relier') {
    const liste = Array.isArray(brut.paires) ? brut.paires : []
    if (!Array.isArray(brut.paires) || horsBornes(liste.length, L.paires)) {
      erreurs.push(`« exercice.paires » doit être une liste de ${L.paires.min} à ${L.paires.max} paires { gauche, droite }${Array.isArray(brut.paires) ? ` (il y en a ${liste.length})` : ''}.`)
    }
    const paires = liste.map((p) => ({ gauche: nettoye(estObjet(p) ? p.gauche : ''), droite: nettoye(estObjet(p) ? p.droite : '') }))
    controlerTextes(paires.map((p) => p.gauche), L.gauche, 'paire (gauche)', erreurs)
    controlerTextes(paires.map((p) => p.droite), L.droite, 'paire (droite)', erreurs)
    if (doublons(paires.map((p) => p.gauche))) erreurs.push('Deux éléments de gauche sont identiques.')
    if (doublons(paires.map((p) => p.droite))) erreurs.push('Deux éléments de droite sont identiques.')
    exercice = { paires }
  } else {
    const listeCases = Array.isArray(brut.cases) ? brut.cases : []
    const listeCartes = Array.isArray(brut.cartes) ? brut.cartes : []
    if (!Array.isArray(brut.cases) || horsBornes(listeCases.length, L.cases)) {
      erreurs.push(`« exercice.cases » doit être une liste de ${L.cases.min} à ${L.cases.max} noms de cases${Array.isArray(brut.cases) ? ` (il y en a ${listeCases.length})` : ''}.`)
    }
    if (!Array.isArray(brut.cartes) || horsBornes(listeCartes.length, L.cartes)) {
      erreurs.push(`« exercice.cartes » doit être une liste de ${L.cartes.min} à ${L.cartes.max} cartes { texte, case }${Array.isArray(brut.cartes) ? ` (il y en a ${listeCartes.length})` : ''}.`)
    }
    const cases = listeCases.map(nettoye)
    const cartes = listeCartes.map((c) => ({ texte: nettoye(estObjet(c) ? c.texte : ''), case: estObjet(c) ? (c.case as number) : -1 }))
    controlerTextes(cases, L.nomCase, 'case', erreurs)
    controlerTextes(cartes.map((c) => c.texte), L.carte, 'carte', erreurs)
    if (doublons(cases)) erreurs.push('Deux cases portent le même nom.')
    if (doublons(cartes.map((c) => c.texte))) erreurs.push('Deux cartes sont identiques.')
    cartes.forEach((c, i) => {
      if (!Number.isInteger(c.case) || c.case < 0 || c.case >= cases.length) {
        erreurs.push(`carte ${i + 1} : « case » doit être le numéro de sa case, en partant de 0 (la 1re case = 0).`)
      }
    })
    exercice = { cases, cartes }
  }

  return erreurs.length ? { erreurs } : { exercice, erreurs }
}
