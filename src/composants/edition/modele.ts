// Modèle d'édition d'un quiz + validation qui reflète les contraintes CHECK de la base.

import { LIMITES_ATELIER, estLienHttps, type FichierAtelier, type LienAtelier, type PromptAtelier } from '../../lib/atelier'
import type { Support } from '../../lib/diapos/modele'
import {
  CONSIGNE_EXERCICE,
  DUREE_EXERCICE,
  estExercice,
  nettoyerExercice,
  nouvelExercice,
  validerExercice,
  type ExerciceAuteur,
} from '../../lib/exercices'

export type TypeQuestion = 'qcm' | 'qcm_multiple' | 'sondage' | 'sondage_multiple' | 'trous' | 'relier' | 'classer' | 'erreur' | 'ordre' | 'estimer' | 'nuage' | 'ouverte' | 'echelle' | 'atelier'

export const TYPES: { valeur: TypeQuestion; libelle: string }[] = [
  { valeur: 'qcm', libelle: 'Choix multiple (une bonne réponse)' },
  { valeur: 'qcm_multiple', libelle: 'Choix multiple (plusieurs bonnes réponses)' },
  { valeur: 'trous', libelle: 'Phrases à trous' },
  { valeur: 'relier', libelle: 'Relier des éléments' },
  { valeur: 'classer', libelle: 'Classer dans des cases' },
  { valeur: 'erreur', libelle: "Chasse à l'erreur" },
  { valeur: 'ordre', libelle: "Remettre dans l'ordre" },
  { valeur: 'estimer', libelle: 'Estimer un nombre' },
  { valeur: 'sondage', libelle: 'Sondage (un seul choix)' },
  { valeur: 'sondage_multiple', libelle: 'Sondage (plusieurs choix)' },
  { valeur: 'nuage', libelle: 'Nuage de mots' },
  { valeur: 'ouverte', libelle: 'Question ouverte' },
  { valeur: 'echelle', libelle: 'Échelle de 1 à 5' },
]

// « Voter, discuter, revoter » est un QCM à une bonne réponse avec une option, proposé comme un type à part à l'ajout.
export type TypeAjout = TypeQuestion | 'deux_votes'
const LIBELLE_DEUX_VOTES = 'Voter, discuter, revoter'
export const TYPES_AJOUT: { valeur: TypeAjout; libelle: string }[] = TYPES.flatMap((t) =>
  t.valeur === 'estimer' ? [t, { valeur: 'deux_votes' as const, libelle: LIBELLE_DEUX_VOTES }] : [t],
)
export const libelleQuestion = (q: Pick<QuestionEdition, 'type' | 'deuxTours'>) =>
  q.type === 'qcm' && q.deuxTours ? LIBELLE_DEUX_VOTES : TYPES.find((t) => t.valeur === q.type)?.libelle ?? ''

export const LIBELLE_ATELIER = 'Atelier à son rythme'

export const DUREES = [15, 20, 30, 45, 60, 90, 120]

export const LIMITES = {
  titre: 120,
  description: 500,
  enonce: 300,
  explication: 800,
  choix: 200, // une proposition (stricte)
  choixConfort: 120, // au-delà : avertissement doux (écran projeté)
  enonceConfort: 160,
  libelleEchelle: 40,
  choixMin: 2,
  choixMax: 6,
  maxReponses: 10,
}

// --- Code permanent du quiz (voir docs/SPEC-CODE-PERMANENT-REPONSES-MULTIPLES.md) ---
export const CODE_MIN = 4
export const CODE_MAX = 10
/** Saisie du code : insensible à la casse, espaces retirés, seuls A-Z et 0-9 sont gardés. */
export const normaliserCode = (brut: string) => brut.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_MAX)
export const codeValide = (code: string) => /^[A-Z0-9]{4,10}$/.test(code)

export interface QuestionEdition {
  id: string // identifiant (généré côté écran, conservé tel quel en base)
  type: TypeQuestion
  enonce: string
  choix: string[]
  bonne: number | null
  bonnes: number[] // qcm_multiple : indices (0-based) des bonnes réponses, au moins 2
  deuxTours: boolean // qcm : premier vote, discussion, deuxième vote
  annoncerNombre: boolean // qcm_multiple : dire aux participants combien il y a de bonnes réponses
  libelleMin: string
  libelleMax: string
  duree: number
  explication: string // « Pourquoi ? » facultatif, affiché après la fermeture de la question
  /** Question ouverte : nombre de réponses que chaque participant peut envoyer (1 à 10). */
  maxReponses: number
  image: string | null // chemin de la photo de la question dans le stockage (facultatif)
  // « Propositions en photos » (QCM) : null = option désactivée ; sinon une entrée par proposition, '' = photo pas encore ajoutée.
  // Toujours de la même longueur que `choix` et dans le même ordre.
  imagesChoix: string[] | null
  /** Phrases à trous, relier, classer, chasse à l'erreur : le contenu de l'exercice, réponses comprises (null pour les autres types). */
  exercice: ExerciceAuteur | null
  /** Atelier seulement : étapes dans l'ordre. `enonce` = titre de l'atelier, `explication` = consigne générale (facultative). */
  etapes: EtapeEdition[]
}

// Une étape d'atelier, telle qu'elle est éditée (table `etapes_atelier`).
export interface EtapeEdition {
  id: string
  titre: string
  consigne: string // Markdown simple
  fichiers: FichierAtelier[]
  liens: LienAtelier[]
  prompts: PromptAtelier[]
  renduAttendu: boolean
}

export function nouvelleEtape(): EtapeEdition {
  return { id: crypto.randomUUID(), titre: '', consigne: '', fichiers: [], liens: [], prompts: [], renduAttendu: false }
}

export interface LigneEtape {
  id: string
  question_id: string
  ordre: number
  titre: string
  consigne: string | null
  fichiers: FichierAtelier[] | null
  liens: LienAtelier[] | null
  prompts: PromptAtelier[] | null
  rendu_attendu: boolean | null
}
export const COLONNES_ETAPES = 'id, question_id, ordre, titre, consigne, fichiers, liens, prompts, rendu_attendu'

export function etapeDepuisLigne(l: LigneEtape): EtapeEdition {
  return {
    id: l.id,
    titre: l.titre,
    consigne: l.consigne ?? '',
    fichiers: l.fichiers ?? [],
    liens: l.liens ?? [],
    prompts: l.prompts ?? [],
    renduAttendu: l.rendu_attendu ?? false,
  }
}

export function etapeVersLigne(e: EtapeEdition, questionId: string, ordre: number) {
  return {
    id: e.id,
    question_id: questionId,
    ordre,
    titre: e.titre.trim(),
    consigne: e.consigne.trim(),
    fichiers: e.fichiers,
    liens: e.liens.map((l) => ({ url: l.url.trim(), libelle: l.libelle.trim() })),
    prompts: e.prompts.map((p) => ({ titre: p.titre.trim(), texte: p.texte.trim() })),
    rendu_attendu: e.renduAttendu,
  }
}

export interface ErreursEtape {
  titre?: string
  consigne?: string
  liens?: string
  prompts?: string
}

export function validerEtape(e: EtapeEdition): ErreursEtape {
  const r: ErreursEtape = {}
  const titre = e.titre.trim()
  if (!titre) r.titre = "Donne un titre à l'étape."
  else if (titre.length > LIMITES_ATELIER.titreEtape) r.titre = `Le titre de l'étape est trop long (${LIMITES_ATELIER.titreEtape} caractères maximum).`
  if (e.consigne.trim().length > LIMITES_ATELIER.consigne) r.consigne = `La consigne est trop longue (${LIMITES_ATELIER.consigne} caractères maximum).`
  if (e.liens.some((l) => !estLienHttps(l.url) || !l.url.trim().toLowerCase().startsWith('https://'))) {
    r.liens = "Chaque lien doit commencer par https://. Corrige-le ou retire-le."
  } else if (e.liens.some((l) => !l.libelle.trim() || l.libelle.trim().length > LIMITES_ATELIER.libelleLien)) {
    r.liens = `Donne un nom à chaque lien (${LIMITES_ATELIER.libelleLien} caractères maximum).`
  }
  if (e.prompts.some((p) => !p.titre.trim() || !p.texte.trim())) {
    r.prompts = 'Remplis le titre et le texte de chaque prompt, ou retire ceux qui sont vides.'
  } else if (e.prompts.some((p) => p.texte.trim().length > LIMITES_ATELIER.texteprompt || p.titre.trim().length > LIMITES_ATELIER.titrePrompt)) {
    r.prompts = `Un prompt est trop long (${LIMITES_ATELIER.texteprompt} caractères maximum pour le texte).`
  }
  if (e.fichiers.length > LIMITES_ATELIER.fichiers || e.liens.length > LIMITES_ATELIER.liens || e.prompts.length > LIMITES_ATELIER.prompts) {
    r.prompts = r.prompts ?? 'Pas plus de 10 fichiers, 10 liens et 10 prompts par étape.'
  }
  return r
}

export function etapeAErreur(e: ErreursEtape): boolean {
  return Object.keys(e).length > 0
}

// Moments de célébration : « après la question N, afficher ce message à toute la salle ».
export interface CelebrationEdition {
  apres: number // numéro de la question (à partir de 1)
  message: string
}
export const CELEBRATIONS = { max: 10, messageMax: 140 }
export const SUGGESTIONS_CELEBRATION = [
  'La moitié du chemin, bravo à toute la salle !',
  'Dernière ligne droite, on continue ensemble !',
]

export const celebrationsDepuisBase = (brut: unknown): CelebrationEdition[] =>
  (Array.isArray(brut) ? brut : []).map((c: { apres_question?: number; message?: string }) => ({
    apres: Number(c.apres_question) || 1,
    message: String(c.message ?? ''),
  }))
export const celebrationsVersBase = (c: CelebrationEdition[]) =>
  [...c].sort((x, y) => x.apres - y.apres).map((x) => ({ apres_question: x.apres, message: x.message.trim() }))

export function validerCelebrations(c: CelebrationEdition[]): string | undefined {
  if (c.length > CELEBRATIONS.max) return `Pas plus de ${CELEBRATIONS.max} moments de célébration.`
  if (c.some((x) => !x.message.trim())) return 'Écris un message pour chaque moment de célébration, ou retire ceux qui sont vides.'
  if (c.some((x) => x.message.trim().length > CELEBRATIONS.messageMax)) return `Un message est trop long (${CELEBRATIONS.messageMax} caractères maximum).`
  if (new Set(c.map((x) => x.apres)).size !== c.length) return 'Deux messages sont placés après la même question : choisis une question différente pour chacun.'
  return undefined
}

export interface QuizEdition {
  titre: string
  description: string
  /** Code permanent du quiz (majuscules et chiffres). Vide seulement si la base n'en a pas encore donné. */
  code: string
  celebrations: CelebrationEdition[]
  /** Mode compétition : points + classement (éteint par défaut, quiz 100 % coopératif). */
  modeCompetition: boolean
  /** Charte graphique (quiz.charte_id) : null = REVOLia. */
  charteId: string | null
  /** Logo de l'organisateur (chemins dans le bucket `organisateurs`) : seulement avec la charte REVOLia. */
  logoOrganisateur: string | null
  logoOrganisateurFonce: string | null
  /** Taille du logo de l'organisateur en % (75 à 250, 100 par défaut). */
  tailleLogoOrganisateur: number
  questions: QuestionEdition[]
  /** Slides mêlées aux questions (null : quiz sans support). */
  support: Support | null
}

/** Question à propositions (QCM ou sondage) : propositions, photos des propositions, mélange… */
export const estQcm = (type: TypeQuestion) => type === 'qcm' || type === 'qcm_multiple' || type === 'sondage' || type === 'sondage_multiple'
/** Sondage : des propositions, mais aucune bonne réponse (ni juste ni faux, pas de score). */
export const estSondage = (type: TypeQuestion) => type === 'sondage' || type === 'sondage_multiple'
/** Plusieurs propositions cochables (QCM à plusieurs bonnes réponses ou sondage à plusieurs choix). */
export const estMultiple = (type: TypeQuestion) => type === 'qcm_multiple' || type === 'sondage_multiple'

export function nouvelleQuestion(ajout: TypeAjout): QuestionEdition {
  const type = ajout === 'deux_votes' ? 'qcm' : ajout
  return {
    id: crypto.randomUUID(),
    type,
    enonce: estExercice(type) ? CONSIGNE_EXERCICE[type] : '',
    choix: type === 'qcm' || type === 'sondage' ? ['', ''] : estMultiple(type) ? ['', '', ''] : [],
    bonne: null,
    bonnes: [],
    deuxTours: ajout === 'deux_votes',
    annoncerNombre: true,
    libelleMin: '',
    libelleMax: '',
    duree: estExercice(type) ? DUREE_EXERCICE[type] : 30,
    explication: '',
    maxReponses: 1,
    image: null,
    imagesChoix: null,
    exercice: estExercice(type) ? nouvelExercice(type) : null,
    etapes: type === 'atelier' ? [nouvelleEtape()] : [],
  }
}

export function dupliquerQuestion(q: QuestionEdition): QuestionEdition {
  // Les fichiers photo sont partagés avec l'original (seuls les chemins sont copiés).
  return {
    ...q,
    id: crypto.randomUUID(),
    etapes: q.etapes.map((e) => ({ ...e, id: crypto.randomUUID(), fichiers: [...e.fichiers], liens: [...e.liens], prompts: [...e.prompts] })),
    choix: [...q.choix], bonnes: [...q.bonnes], imagesChoix: q.imagesChoix ? [...q.imagesChoix] : null,
    exercice: q.exercice ? structuredClone(q.exercice) : null,
  }
}

export const lettrePhoto = (i: number) => String.fromCharCode(65 + i)

// Active ou retire l'option « Propositions en photos » (le retrait efface les chemins des photos de la question).
export function basculerPhotosChoix(q: QuestionEdition, actif: boolean): QuestionEdition {
  if (!estQcm(q.type)) return q
  return { ...q, imagesChoix: actif ? q.choix.map((_, i) => q.imagesChoix?.[i] ?? '') : null }
}

// Ajoute une proposition vide (et sa photo manquante si les propositions sont en photos).
export function ajouterProposition(q: QuestionEdition): QuestionEdition {
  if (q.choix.length >= LIMITES.choixMax) return q
  return { ...q, choix: [...q.choix, ''], imagesChoix: q.imagesChoix ? [...q.imagesChoix, ''] : null }
}

// Retire la proposition `i` : la bonne réponse et les photos suivent.
export function retirerProposition(q: QuestionEdition, i: number): QuestionEdition {
  if (q.choix.length <= LIMITES.choixMin || i < 0 || i >= q.choix.length) return q
  let bonne = q.bonne
  if (bonne !== null) {
    if (bonne === i) bonne = null
    else if (bonne > i) bonne = bonne - 1
  }
  return {
    ...q,
    choix: q.choix.filter((_, j) => j !== i),
    imagesChoix: q.imagesChoix ? q.imagesChoix.filter((_, j) => j !== i) : null,
    bonne,
    bonnes: q.bonnes.filter((b) => b !== i).map((b) => (b > i ? b - 1 : b)),
  }
}

// Passe une question à propositions d'un type à l'autre (QCM ⇄ sondage, un choix ⇄ plusieurs) sans toucher aux propositions.
export function convertirQcm(avant: QuestionEdition, vers: 'qcm' | 'qcm_multiple' | 'sondage' | 'sondage_multiple'): QuestionEdition {
  if (avant.type === vers || !estQcm(avant.type)) return avant
  const q = { ...avant, deuxTours: false } // deux votes : seulement avec UNE bonne réponse
  // Vers un sondage : les bonnes réponses sont oubliées.
  if (estSondage(vers)) return { ...q, type: vers, bonne: null, bonnes: [] }
  // D'un sondage vers un QCM : aucune bonne réponse cochée, le formateur la choisira.
  if (estSondage(q.type)) return { ...q, type: vers, bonne: null, bonnes: [] }
  if (vers === 'qcm_multiple') {
    return { ...q, type: vers, bonnes: q.bonne !== null ? [q.bonne] : [], bonne: null }
  }
  // Plusieurs -> une seule : on garde la première bonne réponse cochée.
  const premiere = [...q.bonnes].sort((a, b) => a - b)[0]
  return { ...q, type: vers, bonne: premiere ?? null, bonnes: [] }
}

// Applique une permutation aux propositions : `ordre[k]` = ancien indice de la proposition qui passe en position k.
// La/les bonne(s) réponse(s) suivent leur proposition (indices recalculés).
function reordonner(q: QuestionEdition, ordre: number[]): QuestionEdition {
  const nouvelIndice = new Map<number, number>()
  ordre.forEach((ancien, k) => nouvelIndice.set(ancien, k))
  return {
    ...q,
    choix: ordre.map((ancien) => q.choix[ancien]),
    imagesChoix: q.imagesChoix ? ordre.map((ancien) => q.imagesChoix?.[ancien] ?? '') : null,
    bonne: q.bonne !== null && nouvelIndice.has(q.bonne) ? (nouvelIndice.get(q.bonne) as number) : q.bonne,
    bonnes: q.bonnes.map((b) => nouvelIndice.get(b) ?? b).sort((a, b) => a - b),
  }
}

// Déplace la proposition `de` vers la position `vers` (les autres se décalent).
export function deplacerProposition(q: QuestionEdition, de: number, vers: number): QuestionEdition {
  const n = q.choix.length
  if (de === vers || de < 0 || vers < 0 || de >= n || vers >= n) return q
  const ordre = q.choix.map((_, i) => i)
  const [pris] = ordre.splice(de, 1)
  ordre.splice(vers, 0, pris)
  return reordonner(q, ordre)
}

// Mélange Fisher-Yates ; avec au moins 2 propositions, l'ordre change toujours.
export function melangerPropositions(q: QuestionEdition, aleatoire: () => number = Math.random): QuestionEdition {
  const n = q.choix.length
  if (n < 2) return q
  const ordre = q.choix.map((_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(aleatoire() * (i + 1)))
    ;[ordre[i], ordre[j]] = [ordre[j], ordre[i]]
  }
  if (ordre.every((v, i) => v === i)) ordre.push(ordre.shift() as number) // identité : rotation d'un cran
  return reordonner(q, ordre)
}

// Ligne de la table `questions` telle que lue en base.
export interface LigneQuestion {
  id: string
  ordre: number
  type: TypeQuestion
  enonce: string
  choix: string[] | null
  bonne_reponse: number | null
  bonnes_reponses?: number[] | null
  annoncer_nombre?: boolean | null
  libelle_min: string | null
  libelle_max: string | null
  duree_secondes: number
  explication: string | null
  max_reponses?: number | null
  image_question?: string | null
  images_choix?: string[] | null
  exercice?: ExerciceAuteur | null
  deux_tours?: boolean | null
}

export function depuisLigne(l: LigneQuestion, etapes: EtapeEdition[] = []): QuestionEdition {
  return {
    id: l.id,
    type: l.type,
    enonce: l.enonce,
    choix: l.choix ?? [],
    bonne: l.bonne_reponse,
    bonnes: l.bonnes_reponses ?? [],
    deuxTours: l.deux_tours ?? false,
    annoncerNombre: l.annoncer_nombre ?? true,
    libelleMin: l.libelle_min ?? '',
    libelleMax: l.libelle_max ?? '',
    duree: l.duree_secondes,
    explication: l.explication ?? '',
    maxReponses: l.max_reponses ?? 1,
    image: l.image_question ?? null,
    imagesChoix: l.images_choix ?? null,
    exercice: l.exercice ?? null,
    etapes,
  }
}

export function versLigne(q: QuestionEdition, quizId: string, ordre: number) {
  const qcm = estQcm(q.type)
  const multiple = q.type === 'qcm_multiple'
  const echelle = q.type === 'echelle'
  const atelier = q.type === 'atelier'
  return {
    id: q.id,
    quiz_id: quizId,
    ordre,
    type: q.type,
    enonce: q.enonce.trim(),
    choix: qcm ? q.choix.map((c) => c.trim()) : null,
    bonne_reponse: q.type === 'qcm' ? q.bonne : null,
    bonnes_reponses: multiple ? [...new Set(q.bonnes)].sort((a, b) => a - b) : null,
    deux_tours: q.type === 'qcm' && q.deuxTours,
    annoncer_nombre: multiple ? q.annoncerNombre : true,
    libelle_min: echelle && q.libelleMin.trim() ? q.libelleMin.trim() : null,
    libelle_max: echelle && q.libelleMax.trim() ? q.libelleMax.trim() : null,
    duree_secondes: q.duree,
    explication: q.explication.trim() ? q.explication.trim() : null,
    max_reponses: q.type === 'ouverte' ? q.maxReponses : 1,
    image_question: atelier ? null : q.image || null,
    images_choix: qcm && q.imagesChoix ? q.imagesChoix.map((c) => c.trim()) : null,
    exercice: estExercice(q.type) && q.exercice ? nettoyerExercice(q.type, q.exercice) : null,
  }
}

export interface ErreursQuestion {
  enonce?: string
  choix?: string
  bonne?: string
  libelles?: string
  explication?: string
  maxReponses?: string
  photosChoix?: string
  /** Phrases à trous, relier, classer, chasse à l'erreur : ce qu'il reste à corriger. */
  exercice?: string
  /** Atelier : au moins une étape. */
  etapes?: string
  /** Atelier : une entrée par étape (même ordre). */
  detailEtapes?: ErreursEtape[]
}

export function validerQuestion(q: QuestionEdition): ErreursQuestion {
  const e: ErreursQuestion = {}
  const enonce = q.enonce.trim()
  if (q.type === 'atelier') {
    if (!enonce) e.enonce = "Donne un titre à l'atelier."
    else if (enonce.length > LIMITES.enonce) e.enonce = `Le titre est trop long (${LIMITES.enonce} caractères maximum).`
    if (q.explication.trim().length > LIMITES.explication) {
      e.explication = `La consigne générale est trop longue (${LIMITES.explication} caractères maximum).`
    }
    if (q.etapes.length === 0) e.etapes = 'Ajoute au moins une étape à cet atelier.'
    const details = q.etapes.map(validerEtape)
    if (details.some(etapeAErreur)) e.detailEtapes = details
    return e
  }
  if (!enonce && !q.image) e.enonce = 'Écris la question, ou ajoute une photo.'
  else if (enonce.length > LIMITES.enonce) e.enonce = `La question est trop longue (${LIMITES.enonce} caractères maximum).`

  if (estQcm(q.type)) {
    if (q.choix.length < LIMITES.choixMin) e.choix = 'Ajoute au moins 2 propositions.'
    else if (q.choix.length > LIMITES.choixMax) e.choix = 'Pas plus de 6 propositions.'
    else if (!q.imagesChoix && q.choix.some((c) => !c.trim())) e.choix = 'Remplis chaque proposition, ou retire celles qui sont vides.'
    else if (q.choix.some((c) => c.trim().length > LIMITES.choix)) e.choix = `Une proposition est trop longue (${LIMITES.choix} caractères maximum).`
    if (q.imagesChoix && !e.choix && (q.imagesChoix.length !== q.choix.length || q.imagesChoix.some((c) => !c))) {
      e.photosChoix = 'Ajoute une photo à chaque proposition, ou désactive « Propositions en photos ».'
    }
    if (estSondage(q.type)) {
      // Sondage : pas de bonne réponse à indiquer.
    } else if (q.type === 'qcm') {
      if (q.bonne === null || q.bonne < 0 || q.bonne >= q.choix.length) {
        e.bonne = 'Indique la bonne réponse en cochant une proposition.'
      }
    } else {
      const valides = new Set(q.bonnes.filter((b) => Number.isInteger(b) && b >= 0 && b < q.choix.length))
      if (valides.size < 2) {
        e.bonne = 'Coche au moins 2 bonnes réponses. Pour une seule bonne réponse, passe la question en « une bonne réponse ».'
      }
    }
  }
  if (estExercice(q.type)) {
    const erreur = validerExercice(q.type, q.exercice)
    if (erreur) e.exercice = erreur
  }
  if (q.type === 'echelle') {
    if (q.libelleMin.trim().length > LIMITES.libelleEchelle || q.libelleMax.trim().length > LIMITES.libelleEchelle) {
      e.libelles = `Les libellés sont limités à ${LIMITES.libelleEchelle} caractères.`
    }
  }
  if (q.type === 'ouverte' && (!Number.isInteger(q.maxReponses) || q.maxReponses < 1 || q.maxReponses > LIMITES.maxReponses)) {
    e.maxReponses = `Le nombre de réponses par participant va de 1 à ${LIMITES.maxReponses}.`
  }
  if (q.explication.trim().length > LIMITES.explication) {
    e.explication = `Le « Pourquoi ? » est trop long (${LIMITES.explication} caractères maximum).`
  }
  return e
}

export function aErreur(e: ErreursQuestion): boolean {
  return Object.keys(e).length > 0
}

export function validerCode(code: string): string | undefined {
  if (!codeValide(code)) return `Le code doit faire ${CODE_MIN} à ${CODE_MAX} caractères : des lettres sans accent et des chiffres.`
  return undefined
}

export function validerQuiz(quiz: QuizEdition): { titre?: string; description?: string; code?: string; celebrations?: string; questions: ErreursQuestion[]; ok: boolean } {
  const titre = quiz.titre.trim()
  const r: { titre?: string; description?: string; code?: string; celebrations?: string; questions: ErreursQuestion[]; ok: boolean } = {
    questions: quiz.questions.map(validerQuestion),
    ok: true,
  }
  // Titre vide : permis, le quiz est alors enregistré « Sans titre » (l'éditeur garde le champ visible en haut).
  if (titre.length > LIMITES.titre) r.titre = `Le titre est trop long (${LIMITES.titre} caractères maximum).`
  if (quiz.description.trim().length > LIMITES.description) {
    r.description = `La description est trop longue (${LIMITES.description} caractères maximum).`
  }
  if (quiz.code !== '') r.code = validerCode(quiz.code)
  r.celebrations = validerCelebrations(quiz.celebrations)
  r.ok = !r.titre && !r.description && !r.code && !r.celebrations && !r.questions.some(aErreur)
  return r
}
