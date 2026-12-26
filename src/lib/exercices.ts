// Exercices : phrases à trous, relier, classer, chasse à l'erreur, ordre, estimation (voir docs/SPEC-EXERCICES.md).
// Deux formes du même exercice :
//   - `ExerciceAuteur` : ce que le formateur écrit (contient les réponses), table `questions` ;
//   - `ContenuExercice` : ce que la salle reçoit, mélangé par le serveur, sans la solution.

export type TypeExercice = 'trous' | 'relier' | 'classer' | 'erreur' | 'ordre' | 'estimer'
export const estExercice = (type: string): type is TypeExercice => ['trous', 'relier', 'classer', 'erreur', 'ordre', 'estimer'].includes(type)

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
  etapesMin: 3,
  etapesMax: 6,
  etape: 80,
  unite: 30,
  borne: 1_000_000_000, // estimation : nombres entiers, de −1 milliard à 1 milliard
  echelleMin: 5, // écart minimum entre le plus petit et le plus grand nombre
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
export interface OrdreAuteur {
  /** Dans le bon ordre : le serveur mélange au lancement. */
  etapes: string[]
}
export interface EstimerAuteur {
  /** null = pas encore écrit. */
  valeur: number | null
  min: number | null
  max: number | null
  unite: string
  /** Écart accepté : à moins de `marge`, l'estimation compte comme juste. */
  marge: number | null
}
export type ExerciceAuteur = TrousAuteur | RelierAuteur | ClasserAuteur | ErreurAuteur | OrdreAuteur | EstimerAuteur

export function nouvelExercice(type: TypeExercice): ExerciceAuteur {
  if (type === 'trous') return { texte: '', intrus: [] }
  if (type === 'relier') return { paires: [1, 2, 3].map(() => ({ gauche: '', droite: '' })) }
  if (type === 'erreur') return { source: '', passages: [false, true, false].map((erreur) => ({ texte: '', erreur, correction: '' })) }
  if (type === 'ordre') return { etapes: ['', '', ''] }
  if (type === 'estimer') return { valeur: null, min: 0, max: 100, unite: '', marge: 5 }
  return { cases: ['', ''], cartes: [0, 1, 0].map((c) => ({ texte: '', case: c })) }
}

/** Consigne proposée d'office : le formateur la garde ou la réécrit. */
export const CONSIGNE_EXERCICE: Record<TypeExercice, string> = {
  trous: 'Complète le texte avec les bons mots',
  relier: 'Relie chaque élément à ce qui lui correspond',
  classer: 'Range chaque carte dans la bonne case',
  erreur: "Une IA a écrit ce texte : trouve les erreurs",
  ordre: 'Remets les étapes dans le bon ordre',
  estimer: '', // ici, l'énoncé est la question elle-même
}
export const DUREE_EXERCICE: Record<TypeExercice, number> = { trous: 60, relier: 60, classer: 90, erreur: 90, ordre: 90, estimer: 45 }
/** Durée proposée pour chaque type : une question ouverte s'écrit au clavier d'un téléphone, il faut plus de 30 secondes. */
export const dureeConseillee = (type: string): number => (estExercice(type) ? DUREE_EXERCICE[type] : type === 'ouverte' ? 90 : 30)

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
  if (type === 'ordre') return { etapes: (e as OrdreAuteur).etapes.map((t) => t.trim()) }
  if (type === 'estimer') {
    const x = e as EstimerAuteur
    return { valeur: x.valeur, min: x.min, max: x.max, unite: x.unite.trim(), marge: x.marge }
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
  if (type === 'ordre') {
    const { etapes } = nettoyerExercice(type, e) as OrdreAuteur
    if (etapes.length < L.etapesMin || etapes.length > L.etapesMax) return `Il faut de ${L.etapesMin} à ${L.etapesMax} étapes.`
    if (etapes.some((t) => !t)) return 'Remplis chaque étape, ou retire celles qui sont vides.'
    if (etapes.some((t) => t.length > L.etape)) return `Une étape est trop longue (${L.etape} caractères maximum).`
    if (doublon(etapes)) return 'Deux étapes sont identiques : il y aurait deux bons ordres. Change-en une.'
    return undefined
  }
  if (type === 'estimer') {
    const { valeur, min, max, unite, marge } = nettoyerExercice(type, e) as EstimerAuteur
    if (valeur === null) return 'Écris la bonne réponse, en chiffres.'
    if (min === null || max === null) return "Écris le plus petit et le plus grand nombre de l'échelle."
    if (marge === null) return 'Écris la marge acceptée (0 pour un nombre exact).'
    if (![valeur, min, max, marge].every(Number.isInteger)) return 'Utilise des nombres entiers, sans virgule. Tu peux donner le chiffre exact dans le « Pourquoi ? ».'
    if (min < -L.borne || max > L.borne) return 'Ces nombres sont trop grands. Change d’unité, par exemple en millions.'
    if (max - min < L.echelleMin) return `Le plus grand nombre doit dépasser le plus petit d'au moins ${L.echelleMin}.`
    if (valeur < min || valeur > max) return `La bonne réponse doit se trouver entre ${formaterNombre(min)} et ${formaterNombre(max)}.`
    if (marge < 0) return 'La marge ne peut pas être négative.'
    if (marge * 4 > max - min) return `La marge est trop large : ${formaterNombre(Math.floor((max - min) / 4))} au maximum pour cette échelle.`
    if (unite.length > L.unite) return `L'unité est trop longue (${L.unite} caractères maximum).`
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
export interface ContenuOrdre {
  etapes: string[] // mélangées
}
export interface ContenuEstimer {
  min: number
  max: number
  unite: string
  marge: number
  pas: number // écart entre deux crans du curseur
}
export type ContenuExercice = ContenuTrous | ContenuRelier | ContenuClasser | ContenuErreur | ContenuOrdre | ContenuEstimer

/**
 * Un indice par trou, élément de gauche ou carte ; chasse à l'erreur : les passages marqués ;
 * ordre : l'étape placée à chaque position ; estimation : un seul nombre, celui de la personne. null = laissé vide.
 */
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
  if (type === 'ordre') return { etapes: trier((e as OrdreAuteur).etapes.map((t, i) => ou(t, `Étape ${i + 1}`))) }
  if (type === 'estimer') {
    const x = e as EstimerAuteur
    const min = x.min ?? 0
    const max = Math.max(x.max ?? 100, min + LIMITES_EXERCICE.echelleMin)
    return { min, max, unite: x.unite.trim(), marge: x.marge ?? 0, pas: pasEstimation(min, max) }
  }
  const x = e as ClasserAuteur
  return { cases: x.cases.map((c, i) => ou(c, `Case ${i + 1}`)), cartes: trier(x.cartes.map((c) => ou(c.texte, '…'))) }
}

/** Ce que l'on place : étiquettes, définitions ou noms de cases (chasse à l'erreur : les passages à marquer). */
export function optionsExercice(type: TypeExercice, c: ContenuExercice): string[] {
  if (type === 'trous') return (c as ContenuTrous).etiquettes
  if (type === 'relier') return (c as ContenuRelier).droite
  if (type === 'erreur') return (c as ContenuErreur).passages
  if (type === 'ordre') return (c as ContenuOrdre).etapes
  if (type === 'estimer') return []
  return (c as ContenuClasser).cases
}

/** Là où l'on place : trous (numérotés), éléments de gauche ou cartes. */
export function elementsExercice(type: TypeExercice, c: ContenuExercice): string[] {
  if (type === 'trous') return (c as ContenuTrous).segments.slice(1).map((_, i) => `Trou ${i + 1}`)
  if (type === 'relier') return (c as ContenuRelier).gauche
  if (type === 'erreur') return Array.from({ length: (c as ContenuErreur).nb }, (_, i) => `Erreur ${i + 1}`)
  if (type === 'ordre') return (c as ContenuOrdre).etapes.map((_, i) => `Position ${i + 1}`)
  if (type === 'estimer') return ['Estimation']
  return (c as ContenuClasser).cartes
}

/** Rappel « Tu as répondu… » : « prompt ; contexte » ou « Prompt : la consigne ; … ». */
export function libelleReponseExercice(type: TypeExercice, c: ContenuExercice, reponse: ReponseExercice): string {
  if (type === 'estimer') return typeof reponse[0] === 'number' ? avecUnite(reponse[0], (c as ContenuEstimer).unite) : ''
  const options = optionsExercice(type, c)
  const elements = elementsExercice(type, c)
  const mot = (v: number | null) => (v === null ? '…' : options[v] ?? '…')
  return reponse.map((v, i) => (type === 'trous' || type === 'erreur' ? mot(v) : type === 'ordre' ? `${i + 1}. ${mot(v)}` : `${elements[i]} : ${mot(v)}`)).join(type === 'ordre' ? '\n' : ' ; ')
}

/** Quels éléments sont justes ? Même règle que la base : on compare les mots (une étiquette peut exister en double). */
export function elementsJustes(type: TypeExercice, c: ContenuExercice, solution: number[], reponse: ReponseExercice): boolean[] {
  if (type === 'erreur') return solution.map((bon) => reponse.includes(bon)) // l'ordre des marques ne compte pas
  if (type === 'estimer') return solution.map((bon, i) => typeof reponse[i] === 'number' && Math.abs((reponse[i] as number) - bon) <= (c as ContenuEstimer).marge)
  const options = optionsExercice(type, c)
  return solution.map((bon, i) => {
    const v = reponse[i]
    return v !== null && v !== undefined && options[v]?.toLowerCase() === options[bon]?.toLowerCase()
  })
}

/** Contribution à la jauge : « 2 » ou « 1,8 ». */
export const formaterContribution = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')

// --- Estimation -----------------------------------------------------------------------------

/** Écart entre deux crans du curseur : même règle que pas_estimation dans la base (200 crans au plus). */
export function pasEstimation(min: number, max: number): number {
  for (let dizaine = 1; ; dizaine *= 10) {
    for (const m of [1, 2, 5]) if (max - min <= 200 * m * dizaine) return m * dizaine
  }
}

/** Les crans du curseur : des nombres ronds, et toujours les deux bouts de l'échelle. */
export function cransEstimation({ min, max, pas }: ContenuEstimer): { nombre: number; valeur: (cran: number) => number } {
  const depart = Math.floor(min / pas)
  const nombre = Math.ceil(max / pas) - depart
  return { nombre, valeur: (cran) => Math.max(min, Math.min(max, (depart + cran) * pas)) }
}

/** « 2024 » reste une année ; à partir de 10 000, les chiffres sont groupés : « 12 345 ». */
export const formaterNombre = (n: number) => (Math.abs(n) >= 10_000 ? n.toLocaleString('fr-FR') : String(n)).replace('-', '−')
export const avecUnite = (n: number, unite: string) => (unite ? `${formaterNombre(n)}\u00a0${unite}` : formaterNombre(n))
