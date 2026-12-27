// Après la session : la fiche du participant et ses trois exercices (J+1, J+3, J+7). Voir docs/SPEC-APRES-SESSION.md.
// Le serveur décide de tout : organisme autorisé, formation activée, exercice ouvert, correction.
import { appelerRpc } from './api'
import type { ChartesSession } from './charte'
import type { ContenuExercice, ExerciceAuteur, ReponseExercice, TypeExercice } from './exercices'
import { supabase } from './supabase'

export type Point = 'reflexe' | 'essaye' | 'pas_encore'
export const POINTS: { valeur: Point; libelle: string }[] = [
  { valeur: 'reflexe', libelle: "C'est devenu un réflexe" },
  { valeur: 'essaye', libelle: "J'ai essayé" },
  { valeur: 'pas_encore', libelle: 'Pas encore' },
]

export interface ExerciceFiche {
  numero: 1 | 2 | 3
  date: string // AAAA-MM-JJ
  disponible: boolean
  fait: boolean
}
export interface Fiche {
  titre: string
  date: string
  expire_le: string
  adresse: 'tu' | 'vous'
  charte: ChartesSession | null
  pseudo: string
  action: string
  essentiel: string[]
  prompt: string
  inscrit: boolean
  arretee: boolean
  email_possible: boolean
  url_confidentialite: string | null
  exercices: ExerciceFiche[]
  jour1: {
    type: TypeExercice
    enonce: string
    exercice: ContenuExercice
    // Seulement une fois la réponse donnée
    reponse?: ReponseExercice
    solution?: number[]
    corrections?: string[] | null
    explication?: string | null
  } | null
  jour3: { titre: string; intro: string; prompt: string } | null
  point: Point | null
  /** Seulement depuis un lien reçu par email. */
  nouvelles: { inscrit: boolean } | null
}

// --- Participant ------------------------------------------------------------------------------
export const lireEtatApres = (session: string) => appelerRpc<{ jeton: string | null; actions: string[] } | null>('apres_etat', { p_session: session })
export const creerFiche = (session: string, action: string) => appelerRpc<string>('apres_creer_fiche', { p_session: session, p_action: action })
export const lireFiche = (jeton: string) => appelerRpc<Fiche>('apres_fiche', { p_jeton: jeton })
export const arreterFiche = (jeton: string) => appelerRpc<void>('apres_arreter', { p_jeton: jeton })
export const repondreFiche = (jeton: string, numero: number, valeur: ReponseExercice | Point | null) =>
  appelerRpc<Fiche>('apres_repondre', { p_jeton: jeton, p_numero: numero, p_valeur: valeur })

/** Renvoie l'adresse à garder : le lien reçu par email change avec l'adresse. */
export async function inscrireFiche(ancien: string, email: string): Promise<string> {
  const jeton = await appelerRpc<string>('apres_inscrire', { p_jeton: ancien, p_email: email })
  // La fiche part tout de suite, sans faire attendre. Si cet appel échoue, l'envoi planifié la prend dans le quart d'heure.
  void supabase.functions.invoke('apres-session', { body: { jeton } }).catch(() => {})
  return jeton
}

const formatJour = new Intl.DateTimeFormat('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
/** « mercredi 20 janvier » */
export const jourExercice = (date: string) => formatJour.format(new Date(`${date}T12:00:00Z`))

const echapper = (t: string) => t.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')
/** Les trois dates pour l'agenda du téléphone : aucune adresse email n'est demandée. Heure locale, sans fuseau. */
export function fichierAgenda(fiche: Fiche, adresseFiche: string): string {
  const lignes = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//REVOLia//REVOLia Live//FR', 'CALSCALE:GREGORIAN']
  for (const e of fiche.exercices) {
    const jour = e.date.replace(/-/g, '')
    lignes.push(
      'BEGIN:VEVENT',
      `UID:${adresseFiche.split('/').pop()}-${e.numero}@revolia.be`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
      `DTSTART:${jour}T083000`,
      `DTEND:${jour}T084000`,
      `SUMMARY:${echapper(`REVOLia : exercice ${e.numero} sur 3`)}`,
      `DESCRIPTION:${echapper(`3 minutes : ${adresseFiche}/${e.numero}`)}`,
      `URL:${adresseFiche}/${e.numero}`,
      'END:VEVENT',
    )
  }
  return [...lignes, 'END:VCALENDAR', ''].join('\r\n')
}

// --- Formateur --------------------------------------------------------------------------------
export interface ContenuApres {
  actions: string[]
  essentiel: string[]
  prompt: string
  jour1: { type: TypeExercice; enonce: string; exercice: ExerciceAuteur; explication: string }
  jour3: { titre: string; intro: string; prompt: string }
}
export const lireApres = (quiz: string) => appelerRpc<{ titre: string; contenu: ContenuApres | null; actif: boolean }>('apres_lire', { p_quiz: quiz })
export const enregistrerApres = (quiz: string, contenu: ContenuApres, actif: boolean) =>
  appelerRpc<void>('apres_enregistrer', { p_quiz: quiz, p_contenu: contenu, p_actif: actif })

export interface GroupeApres {
  id: string
  titre: string
  organisme: string | null
  debut: string
  horaire_a_confirmer: boolean
  autorise: boolean
}
export interface GroupesApres {
  /** La présentation a des exercices validés. */
  actif: boolean
  choisie?: string | null
  seances: GroupeApres[]
}
export const lireGroupes = (quiz: string | null, session: string | null = null) => appelerRpc<GroupesApres>('apres_groupes', { p_quiz: quiz, p_session: session })
export const rattacherSession = (session: string, seance: string | null) => appelerRpc<RefusApres | null>('apres_rattacher', { p_session: session, p_seance: seance })

export type RefusApres = 'sans_groupe' | 'organisme_exclu' | 'formation_eteinte' | 'seance_non_confirmee' | 'autre_jour' | 'nom_exclu' | 'seance_exclue_en_meme_temps'
export const RAISONS: Record<RefusApres, string> = {
  sans_groupe: 'Aucun groupe choisi : rien n’est proposé aux participants.',
  organisme_exclu: 'Cet organisme est exclu : rien n’est proposé à ses participants.',
  formation_eteinte: 'Les exercices sont éteints pour cette formation : rien n’est proposé aux participants.',
  seance_non_confirmee: 'La séance n’est pas confirmée : rien n’est proposé aux participants.',
  autre_jour: 'La séance n’a pas lieu le jour de la session : rien n’est proposé aux participants.',
  nom_exclu: 'Le titre ou la charte porte le nom d’un organisme exclu : par prudence, rien n’est proposé.',
  seance_exclue_en_meme_temps: 'Une séance d’un organisme exclu a lieu au même moment : par prudence, rien n’est proposé.',
}

export interface BilanApres {
  refus: RefusApres | null
  fiches: number
  inscrits: number
  arrets: number
  faits: [number, number, number]
  au_moins_un: number
  essaye: number
  nouvelles: number
}
export const lireBilanApres = (session: string) => appelerRpc<BilanApres>('apres_bilan', { p_session: session })

// --- Administration ---------------------------------------------------------------------------
/** Identifiants des organismes autorisés et des formations activées. Tout le reste est exclu. */
export interface ReglagesApres {
  organismes: string[]
  seances: string[]
}
export const lireReglagesApres = () => appelerRpc<ReglagesApres>('apres_admin_etat')
export const reglerApresOrganisme = (organisme: string, autorise: boolean) => appelerRpc<void>('apres_admin_regler_organisme', { p_organisme: organisme, p_autorise: autorise })
export const reglerApresSeance = (seance: string, actif: boolean) => appelerRpc<void>('apres_admin_regler_seance', { p_seance: seance, p_actif: actif })
