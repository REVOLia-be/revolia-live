// Exercices (phrases à trous, relier, classer, chasse à l'erreur, ordre, estimation) : contrôle du contenu, sans rien lire ni écrire.
// Mêmes règles que la fonction SQL `exercice_valide` (migration 20261228090100_ordre_estimer.sql).
// Ce fichier existe à l'identique dans `mcp/` et `generer-questions/` (chaque fonction Edge se déploie
// seule) : toute modification se fait dans les deux.

export const TYPES_EXERCICE = ['trous', 'relier', 'classer', 'erreur', 'ordre', 'estimer'] as const
export type TypeExercice = (typeof TYPES_EXERCICE)[number]
export const estExercice = (t: unknown): t is TypeExercice => TYPES_EXERCICE.includes(t as TypeExercice)

/** Durée conseillée (secondes) quand aucune n'est donnée. */
export const DUREE_EXERCICE: Record<TypeExercice, number> = { trous: 60, relier: 60, classer: 90, erreur: 90, ordre: 90, estimer: 45 }
/** Durée proposée pour chaque type : une question ouverte s'écrit au clavier d'un téléphone, il faut plus de 30 secondes. */
export const dureeConseillee = (type: unknown): number => (estExercice(type) ? DUREE_EXERCICE[type] : type === 'ouverte' ? 90 : 30)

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
  source: 400,
  passages: { min: 3, max: 8 },
  passage: 160,
  erreurs: { min: 1, max: 4 },
  correction: 120,
  etapes: { min: 3, max: 6 },
  etape: 80,
  unite: 30,
  borne: 1_000_000_000,
  echelleMin: 5,
} as const

export type Exercice =
  | { texte: string; intrus: string[] }
  | { paires: { gauche: string; droite: string }[] }
  | { cases: string[]; cartes: { texte: string; case: number }[] }
  | { source: string; passages: { texte: string; erreur: boolean; correction: string }[] }
  | { etapes: string[] }
  | { valeur: number; min: number; max: number; unite: string; marge: number }

const CHAMPS: Record<TypeExercice, string[]> = {
  trous: ['texte', 'intrus'],
  relier: ['paires'],
  classer: ['cases', 'cartes'],
  erreur: ['source', 'passages'],
  ordre: ['etapes'],
  estimer: ['valeur', 'min', 'max', 'unite', 'marge'],
}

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
  } else if (type === 'erreur') {
    const liste = Array.isArray(brut.passages) ? brut.passages : []
    const source = nettoye(brut.source)
    if (longueur(source) > L.source) erreurs.push(`« exercice.source » fait ${longueur(source)} caractères, le maximum est ${L.source}.`)
    if (!Array.isArray(brut.passages) || horsBornes(liste.length, L.passages)) {
      erreurs.push(`« exercice.passages » doit être une liste de ${L.passages.min} à ${L.passages.max} passages { texte, erreur, correction }${Array.isArray(brut.passages) ? ` (il y en a ${liste.length})` : ''}.`)
    }
    const passages = liste.map((p) => {
      const o = estObjet(p) ? p : {}
      return { texte: nettoye(o.texte), erreur: o.erreur === true, correction: o.erreur === true ? nettoye(o.correction) : '' }
    })
    controlerTextes(passages.map((p) => p.texte), L.passage, 'passage', erreurs)
    if (doublons(passages.map((p) => p.texte))) erreurs.push('Deux passages sont identiques.')
    liste.forEach((p, i) => {
      if (!estObjet(p) || typeof p.erreur !== 'boolean') erreurs.push(`passage ${i + 1} : « erreur » doit être true (le passage contient une erreur) ou false.`)
    })
    passages.forEach((p, i) => {
      if (!p.erreur) return
      if (!p.correction) erreurs.push(`passage ${i + 1} : « correction » est obligatoire pour un passage qui contient une erreur.`)
      else if (longueur(p.correction) > L.correction) erreurs.push(`passage ${i + 1} : la correction fait ${longueur(p.correction)} caractères, le maximum est ${L.correction}. Raccourcis.`)
    })
    const nb = passages.filter((p) => p.erreur).length
    if (horsBornes(nb, L.erreurs)) erreurs.push(`Il faut ${L.erreurs.min} à ${L.erreurs.max} passages avec « erreur » à true (il y en a ${nb}).`)
    if (passages.length > 0 && nb === passages.length) erreurs.push('Garde au moins un passage juste.')
    exercice = { source, passages }
  } else if (type === 'ordre') {
    const liste = Array.isArray(brut.etapes) ? brut.etapes : []
    if (!Array.isArray(brut.etapes) || horsBornes(liste.length, L.etapes)) {
      erreurs.push(`« exercice.etapes » doit être une liste de ${L.etapes.min} à ${L.etapes.max} étapes, dans le bon ordre${Array.isArray(brut.etapes) ? ` (il y en a ${liste.length})` : ''}.`)
    }
    const etapes = liste.map(nettoye)
    controlerTextes(etapes, L.etape, 'étape', erreurs)
    if (doublons(etapes)) erreurs.push('Deux étapes sont identiques.')
    exercice = { etapes }
  } else if (type === 'estimer') {
    const unite = nettoye(brut.unite)
    const [valeur, min, max] = [brut.valeur, brut.min, brut.max].map((v) => (Number.isInteger(v) ? (v as number) : NaN))
    if ([valeur, min, max].some(Number.isNaN)) {
      erreurs.push('« exercice.valeur », « exercice.min » et « exercice.max » sont obligatoires : des nombres entiers, sans virgule (le chiffre exact peut aller dans l\'explication).')
    }
    if (min < -L.borne || max > L.borne) erreurs.push('« exercice.min » et « exercice.max » : au plus 1 milliard. Change d\'unité, par exemple en millions.')
    if (max - min < L.echelleMin) erreurs.push(`« exercice.max » doit dépasser « exercice.min » d'au moins ${L.echelleMin}.`)
    if (valeur < min || valeur > max) erreurs.push('« exercice.valeur » doit se trouver entre « min » et « max ».')
    if (longueur(unite) > L.unite) erreurs.push(`« exercice.unite » fait ${longueur(unite)} caractères, le maximum est ${L.unite}.`)
    // Sans marge donnée : 5 % de l'échelle.
    const marge = brut.marge === undefined || brut.marge === null ? Math.floor((max - min) / 20) : (brut.marge as number)
    const margeMax = Math.floor((max - min) / 4)
    if (!Number.isNaN(margeMax) && (!Number.isInteger(marge) || marge < 0 || marge > margeMax)) {
      erreurs.push(`« exercice.marge » doit être un nombre entier de 0 à ${margeMax} (le quart de l'échelle).`)
    }
    exercice = { valeur, min, max, unite, marge }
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
