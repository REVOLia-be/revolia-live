// Exercices : phrases à trous, relier, classer, chasse à l'erreur (voir docs/SPEC-EXERCICES.md).
// Deux formes du même exercice :
//   - `ExerciceAuteur` : ce que le formateur écrit (contient les réponses), table `questions` ;
//   - `ContenuExercice` : ce que la salle reçoit, mélangé par le serveur, sans la solution.

export type TypeExercice = 'trous' | 'relier' | 'classer' | 'erreur'
export const estExercice = (type: string): type is TypeExercice => type === 'trous' || type === 'relier' || type === 'classer' || type === 'erreur'

export const LIMITES_EXERCICE = {
  texte: 500,
  trous: 5,
  intrus: 2,
  mot: 40, // un mot retiré, un intrus, un élément de gauche
  pairesMin: 3,
  pairesMax: 5,
  droite: 80,
  casesMin: 2,
  casesMax: 3,
  case: 30,
  cartesMin: 3,
  cartesMax: 8,
  carte: 80,
  source: 400,
  passagesMin: 3,
  passagesMax: 8,
  passage: 160,
  erreurs: 4,
  correction: 120,
} as const

// --- Côté formateur -------------------------------------------------------------------------

export interface TrousAuteur {
  /** Les mots à retrouver sont entre crochets : « Un bon [prompt] donne du [contexte]. » */
  texte: string
  intrus: string[]
}
export interface RelierAuteur {
  paires: { gauche: string; droite: string }[]
}
export interface ClasserAuteur {
  cases: string[]
  cartes: { texte: string; case: number }[]
}
export interface ErreurAuteur {
  /** Notes de départ, pour vérifier le texte (facultatif). */
  source: string
  passages: { texte: string; erreur: boolean; correction: string }[]
}
export type ExerciceAuteur = TrousAuteur | RelierAuteur | ClasserAuteur | ErreurAuteur

export function nouvelExercice(type: TypeExercice): ExerciceAuteur {
  if (type === 'trous') return { texte: '', intrus: [] }
  if (type === 'relier') return { paires: [1, 2, 3].map(() => ({ gauche: '', droite: '' })) }
  if (type === 'erreur') return { source: '', passages: [false, true, false].map((erreur) => ({ texte: '', erreur, correction: '' })) }
  return { cases: ['', ''], cartes: [0, 1, 0].map((c) => ({ texte: '', case: c })) }
}

/** Consigne proposée d'office : le formateur la garde ou la réécrit. */
export const CONSIGNE_EXERCICE: Record<TypeExercice, string> = {
  trous: 'Complète le texte avec les bons mots',
  relier: 'Relie chaque élément à ce qui lui correspond',
  classer: 'Range chaque carte dans la bonne case',
  erreur: "Une IA a écrit ce texte : trouve les erreurs",
}
export const DUREE_EXERCICE: Record<TypeExercice, number> = { trous: 60, relier: 60, classer: 90, erreur: 90 }

/** Découpe « Un bon [prompt] aide. » en segments ["Un bon ", " aide."] et mots ["prompt"]. */
export function decouperTexte(texte: string): { segments: string[]; mots: string[] } {
  const mots = [...texte.matchAll(/\[([^[\]]+)\]/g)].map((m) => m[1].trim())
  return { segments: texte.split(/\[[^[\]]+\]/), mots }
}

/** Forme enregistrée : textes sans espaces autour, intrus vides retirés. */
export function nettoyerExercice(type: TypeExercice, e: ExerciceAuteur): ExerciceAuteur {
  if (type === 'trous') {
    const x = e as TrousAuteur
    return { texte: x.texte.trim(), intrus: x.intrus.map((i) => i.trim()).filter(Boolean) }
  }
  if (type === 'relier') {
    return { paires: (e as RelierAuteur).paires.map((p) => ({ gauche: p.gauche.trim(), droite: p.droite.trim() })) }
  }
  if (type === 'erreur') {
    const x = e as ErreurAuteur
    return { source: x.source.trim(), passages: x.passages.map((p) => ({ texte: p.texte.trim(), erreur: p.erreur, correction: p.erreur ? p.correction.trim() : '' })) }
  }
  const x = e as ClasserAuteur
  return { cases: x.cases.map((c) => c.trim()), cartes: x.cartes.map((c) => ({ texte: c.texte.trim(), case: c.case })) }
}

const cle = (t: string) => t.trim().toLowerCase()
const doublon = (textes: string[]) => new Set(textes.map(cle)).size !== textes.length

/** Mêmes règles que la fonction exercice_valide de la base. Renvoie ce qu'il reste à corriger, sinon undefined. */
export function validerExercice(type: TypeExercice, e: ExerciceAuteur | null): string | undefined {
  const L = LIMITES_EXERCICE
  if (!e) return "Remplis l'exercice."
  if (type === 'trous') {
    const { texte, intrus } = nettoyerExercice(type, e) as TrousAuteur
    if (!texte) return 'Écris le texte à compléter.'
    if (texte.length > L.texte) return `Le texte est trop long (${L.texte} caractères maximum).`
    const { segments, mots } = decouperTexte(texte)
    if (segments.some((s) => /[[\]]/.test(s))) return 'Un crochet est resté ouvert ou vide. Chaque mot à retrouver est entouré de deux crochets, comme [prompt].'
    if (mots.length === 0) return 'Choisis au moins un mot à retirer : sélectionne-le puis touche « Retirer le mot sélectionné ».'
    if (mots.length > L.trous) return `Pas plus de ${L.trous} trous : au-delà, le texte devient illisible.`
    if (mots.some((m) => !m)) return 'Un trou est vide : écris le mot à retrouver entre les crochets.'
    if ([...mots, ...intrus].some((m) => m.length > L.mot)) return `Un mot à placer est trop long (${L.mot} caractères maximum).`
    if (intrus.length > L.intrus) return `Pas plus de ${L.intrus} mots en trop.`
    if (doublon(intrus) || intrus.some((i) => mots.map(cle).includes(cle(i)))) return 'Un mot en trop est identique à un autre mot. Change-le.'
    if (new Set([...mots, ...intrus].map(cle)).size < 2) return 'Avec un seul mot, il n’y a rien à chercher : ajoute un mot en trop ou un deuxième trou.'
    return undefined
  }
  if (type === 'relier') {
    const { paires } = nettoyerExercice(type, e) as RelierAuteur
    if (paires.length < L.pairesMin || paires.length > L.pairesMax) return `Il faut de ${L.pairesMin} à ${L.pairesMax} paires.`
    if (paires.some((p) => !p.gauche || !p.droite)) return 'Remplis les deux côtés de chaque paire, ou retire celles qui sont vides.'
    if (paires.some((p) => p.gauche.length > L.mot)) return `Un élément de gauche est trop long (${L.mot} caractères maximum).`
    if (paires.some((p) => p.droite.length > L.droite)) return `Un élément de droite est trop long (${L.droite} caractères maximum).`
    if (doublon(paires.map((p) => p.gauche)) || doublon(paires.map((p) => p.droite))) return 'Deux éléments sont identiques : il y aurait deux bonnes réponses. Change-en un.'
    return undefined
  }
  if (type === 'erreur') {
    const { source, passages } = nettoyerExercice(type, e) as ErreurAuteur
    const erreurs = passages.filter((p) => p.erreur)
    if (source.length > L.source) return `Les notes de départ sont trop longues (${L.source} caractères maximum).`
    if (passages.length < L.passagesMin || passages.length > L.passagesMax) return `Il faut de ${L.passagesMin} à ${L.passagesMax} passages.`
    if (passages.some((p) => !p.texte)) return 'Remplis chaque passage, ou retire ceux qui sont vides.'
    if (passages.some((p) => p.texte.length > L.passage)) return `Un passage est trop long (${L.passage} caractères maximum).`
    if (doublon(passages.map((p) => p.texte))) return 'Deux passages sont identiques. Change-en un.'
    if (erreurs.length === 0) return 'Coche « Contient une erreur » pour au moins un passage.'
    if (erreurs.length > L.erreurs) return `Pas plus de ${L.erreurs} erreurs : au-delà, on ne cherche plus, on devine.`
    if (erreurs.length === passages.length) return 'Garde au moins un passage juste, sinon il n’y a rien à chercher.'
    if (erreurs.some((p) => !p.correction)) return 'Écris la correction de chaque erreur.'
    if (erreurs.some((p) => p.correction.length > L.correction)) return `Une correction est trop longue (${L.correction} caractères maximum).`
    return undefined
  }
  const { cases, cartes } = nettoyerExercice(type, e) as ClasserAuteur
  if (cases.length < L.casesMin || cases.length > L.casesMax) return `Il faut ${L.casesMin} ou ${L.casesMax} cases.`
  if (cases.some((c) => !c)) return 'Donne un nom à chaque case.'
  if (cases.some((c) => c.length > L.case)) return `Le nom d'une case est trop long (${L.case} caractères maximum).`
  if (doublon(cases)) return 'Deux cases portent le même nom. Change-en une.'
  if (cartes.length < L.cartesMin || cartes.length > L.cartesMax) return `Il faut de ${L.cartesMin} à ${L.cartesMax} cartes.`
  if (cartes.some((c) => !c.texte)) return 'Remplis chaque carte, ou retire celles qui sont vides.'
  if (cartes.some((c) => c.texte.length > L.carte)) return `Une carte est trop longue (${L.carte} caractères maximum).`
  if (doublon(cartes.map((c) => c.texte))) return 'Deux cartes sont identiques. Change-en une.'
  if (cartes.some((c) => c.case < 0 || c.case >= cases.length)) return 'Choisis une case pour chaque carte.'
  return undefined
}

// --- Côté salle -----------------------------------------------------------------------------

export interface ContenuTrous {
  segments: string[] // toujours un de plus que le nombre de trous
  etiquettes: string[]
}
export interface ContenuRelier {
  gauche: string[]
  droite: string[]
}
export interface ContenuClasser {
  cases: string[]
  cartes: string[]
}
export interface ContenuErreur {
  source: string
  passages: string[] // jamais mélangés : c'est un texte
  nb: number // nombre d'erreurs à trouver
}
export type ContenuExercice = ContenuTrous | ContenuRelier | ContenuClasser | ContenuErreur

/** Un indice par trou, élément de gauche ou carte ; chasse à l'erreur : les passages marqués. null = laissé vide. */
export type ReponseExercice = (number | null)[]

/** Aperçu dans l'éditeur : contenu rangé par ordre alphabétique, donc sans rien dire de la solution. */
export function contenuPourApercu(type: TypeExercice, e: ExerciceAuteur): ContenuExercice {
  const trier = (l: string[]) => [...l].sort((a, b) => a.localeCompare(b, 'fr'))
  const ou = (t: string, defaut: string) => t.trim() || defaut
  if (type === 'trous') {
    const x = e as TrousAuteur
    const { segments, mots } = decouperTexte(x.texte.trim() || 'Ton texte à compléter apparaîtra ici.')
    return { segments, etiquettes: trier([...mots, ...x.intrus.map((i) => i.trim()).filter(Boolean)]) }
  }
  if (type === 'relier') {
    const { paires } = e as RelierAuteur
    return { gauche: paires.map((p, i) => ou(p.gauche, `Élément ${i + 1}`)), droite: trier(paires.map((p) => ou(p.droite, '…'))) }
  }
  if (type === 'erreur') {
    const x = e as ErreurAuteur
    return { source: x.source.trim(), passages: x.passages.map((p, i) => ou(p.texte, `Passage ${i + 1}`)), nb: x.passages.filter((p) => p.erreur).length }
  }
  const x = e as ClasserAuteur
  return { cases: x.cases.map((c, i) => ou(c, `Case ${i + 1}`)), cartes: trier(x.cartes.map((c) => ou(c.texte, '…'))) }
}

/** Ce que l'on place : étiquettes, définitions ou noms de cases (chasse à l'erreur : les passages à marquer). */
export function optionsExercice(type: TypeExercice, c: ContenuExercice): string[] {
  if (type === 'trous') return (c as ContenuTrous).etiquettes
  if (type === 'relier') return (c as ContenuRelier).droite
  if (type === 'erreur') return (c as ContenuErreur).passages
  return (c as ContenuClasser).cases
}

/** Là où l'on place : trous (numérotés), éléments de gauche ou cartes. */
export function elementsExercice(type: TypeExercice, c: ContenuExercice): string[] {
  if (type === 'trous') return (c as ContenuTrous).segments.slice(1).map((_, i) => `Trou ${i + 1}`)
  if (type === 'relier') return (c as ContenuRelier).gauche
  if (type === 'erreur') return Array.from({ length: (c as ContenuErreur).nb }, (_, i) => `Erreur ${i + 1}`)
  return (c as ContenuClasser).cartes
}

/** Rappel « Tu as répondu… » : « prompt ; contexte » ou « Prompt : la consigne ; … ». */
export function libelleReponseExercice(type: TypeExercice, c: ContenuExercice, reponse: ReponseExercice): string {
  const options = optionsExercice(type, c)
  const elements = elementsExercice(type, c)
  const mot = (v: number | null) => (v === null ? '…' : options[v] ?? '…')
  return reponse.map((v, i) => (type === 'trous' || type === 'erreur' ? mot(v) : `${elements[i]} : ${mot(v)}`)).join(' ; ')
}

/** Quels éléments sont justes ? Même règle que la base : on compare les mots (une étiquette peut exister en double). */
export function elementsJustes(type: TypeExercice, c: ContenuExercice, solution: number[], reponse: ReponseExercice): boolean[] {
  if (type === 'erreur') return solution.map((bon) => reponse.includes(bon)) // l'ordre des marques ne compte pas
  const options = optionsExercice(type, c)
  return solution.map((bon, i) => {
    const v = reponse[i]
    return v !== null && v !== undefined && options[v]?.toLowerCase() === options[bon]?.toLowerCase()
  })
}

/** Contribution à la jauge : « 2 » ou « 1,8 ». */
export const formaterContribution = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
