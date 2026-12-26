import { useCallback, useEffect, useRef, useState } from 'react'
import { appelerRpc } from './api'
import { codeErreur, estErreurReseau, messageErreur } from './erreurs'
import { lireDate } from './horloge'
import { secoursSession } from './secours'
import { supabase } from './supabase'
import type { EtapeAtelier } from './atelier'
import type { ContenuExercice, ReponseExercice } from './exercices'

// --- Formats renvoyés par la base (voir supabase/migrations/…_fonctions.sql) ----------------

export type NomEtat = 'attente' | 'question' | 'resultats' | 'bilan' | 'terminee'
export type TypeQuestion = 'qcm' | 'qcm_multiple' | 'sondage' | 'sondage_multiple' | 'trous' | 'relier' | 'classer' | 'erreur' | 'ordre' | 'estimer' | 'nuage' | 'ouverte' | 'echelle' | 'atelier'

/** Question à propositions : QCM (avec bonne(s) réponse(s)) ou sondage (sans bonne réponse). */
export const aPropositions = (type: TypeQuestion) => type === 'qcm' || type === 'qcm_multiple' || type === 'sondage' || type === 'sondage_multiple'
/** Sondage : des propositions, aucune bonne réponse (ni juste ni faux). */
export const estSondage = (type: TypeQuestion) => type === 'sondage' || type === 'sondage_multiple'

export interface Jauge {
  points: number
  maximum: number
  // Anciens champs (paliers en %), plus utilisés à l'écran : remplacés par les « moments de célébration ».
  paliers?: number[]
  paliers_atteints?: number
}

/** QCM à deux votes (« voter, discuter, revoter ») : où en est la question. */
export type PhaseVote = 'vote1' | 'discussion' | 'vote2'
/** Vote avec certitude : 1 « Je devine », 2 « Je pense que oui », 3 « Aucun doute » (null = pas indiquée). */
export interface VoteCertain {
  choix: number
  certitude: number | null
}
/** Répartition du premier vote : régie seulement, jamais projetée ni envoyée aux téléphones. */
export interface PremierVote {
  bonne_reponse: number
  repartition: number[]
  taux: number | null
  nb_certains: number
}

export interface QuestionCourante {
  id: string
  ordre: number // commence à 1
  type: TypeQuestion
  enonce: string // peut être vide si la question est une photo
  /** Photo de la question : chemin dans le stockage « quiz-images ». */
  image?: string | null
  /** Une photo par proposition (QCM) ; `choix[i]` devient une légende facultative. */
  images_choix?: string[] | null
  choix: string[] | null
  libelle_min: string | null
  libelle_max: string | null
  duree_secondes: number
  ouverte_le: string | null
  fin_reponses_le: string | null
  /** Pendant la question : nombre de PERSONNES ayant répondu (une personne ne compte qu'une fois). */
  nb_reponses: number
  /** Nombre TOTAL de réponses reçues (question ouverte à réponses multiples : une personne peut en envoyer plusieurs). */
  nb_reponses_total?: number
  /** Question ouverte : nombre de réponses que chaque participant peut envoyer (1 à 10 ; absent = 1). */
  max_reponses?: number
  /** QCM à deux votes seulement (sinon null). */
  phase?: PhaseVote | null
  phase_le?: string | null
  /** qcm_multiple : nombre de bonnes réponses si le formateur l'annonce, sinon null (jamais les indices avant la fermeture). */
  nb_bonnes?: number | null
  /** Exercice (trous, relier, classer, erreur) : contenu mélangé par le serveur, sans la solution. */
  exercice?: ContenuExercice | null
  /** Atelier : étapes figées de la session, dans l'ordre. `enonce` = titre de l'atelier, `explication` = consigne générale. */
  etapes?: EtapeAtelier[]
  /** Atelier : consigne générale facultative (peut aussi arriver dans `explication`). */
  explication?: string | null
}

/** Atelier en cours : chiffres collectifs seulement, pour tous (jamais de pseudo). */
export interface EtatAtelier {
  repartition: number[] // personnes à chaque étape (1..N)
  ont_termine: number
  nb_bloques: number
}

export interface MaProgression {
  etape: number // 1 = première étape ; N + 1 = terminé
  termine: boolean
  bloque: boolean
  en_route: boolean
}

export interface ResultatsQuestion {
  question_id: string
  /** Question ouverte : nombre TOTAL de réponses (une personne peut en avoir envoyé plusieurs). */
  nb_reponses: number
  /** Question ouverte : nombre de personnes ayant répondu au moins une fois. */
  nb_participants_ayant_repondu?: number
  // QCM
  bonne_reponse?: number
  // QCM à plusieurs bonnes réponses (repartition = personnes ayant coché chaque proposition)
  bonnes_reponses?: number[]
  repartition?: number[]
  taux_reussite?: number | null
  // Exercices : bon indice par élément, part des personnes (%) qui l'a trouvé, nombre de sans-faute
  solution?: number[]
  reussite?: (number | null)[]
  nb_parfaits?: number
  // Chasse à l'erreur : correction de chaque erreur, part des personnes (%) ayant marqué chaque passage
  corrections?: string[]
  marques?: (number | null)[]
  // QCM revoté : le premier vote, pour comparer
  revote?: { repartition_avant: number[]; nb_avant: number; taux_avant: number | null; nb_passes_juste: number; nb_certains_avant: number; nb_certains_apres: number }
  mon_premier_vote?: number | null
  // Estimation : toutes les réponses, triées et sans nom, et celle du milieu de la salle
  estimations?: number[]
  mediane?: number | null
  /** Participant : juste ou non, élément par élément (null = n'a pas répondu). */
  mon_detail?: boolean[] | null
  // Échelle (repartition = nombre de réponses pour 1, 2, 3, 4, 5)
  moyenne?: number | null
  // Nuage de mots
  mots?: { mot: string; nombre: number }[]
  // Question ouverte (sans pseudo)
  reponses?: { id: string; texte: string; coup_de_coeur: boolean }[]
  // « Pourquoi ? » : facultatif, renvoyé seulement après la fermeture de la question
  explication?: string | null
  // Côté participant uniquement
  ma_reponse?: number | ReponseExercice | string | null
  /** Question ouverte : tous mes textes, dans l'ordre d'envoi. */
  mes_reponses?: string[]
  est_correcte?: boolean | null
  /** qcm_multiple et exercices : une partie trouvée, sans avoir tout bon. */
  presque?: boolean
  /** 1 pour avoir répondu, plus la part juste (1,8 pour 4 trous sur 5). */
  ma_contribution?: number
}

export type NomMention = 'a_repondu_a_tout' | 'plus_belle_progression' | 'coup_de_coeur'

export interface Mention {
  type: NomMention
  pseudo: string
  texte: string | null
}

export interface Bilan {
  jauge: Jauge
  nb_participants: number
  nb_reponses: number
  taux_reussite_qcm: number | null
  nuage: { mot: string; nombre: number }[]
  mentions: Mention[]
  /** Mode compétition seulement : les 5 premières places avec leurs scores. */
  podium?: LigneClassement[]
}

// --- Mode compétition (voir docs/SPEC-PRECEDENTE-COMPETITION.md) ---
export interface LigneClassement {
  rang: number
  pseudo: string
  score: number
}

/** Présent seulement si le quiz est en mode compétition. Jamais la liste complète ni les derniers. */
export interface EtatCompetition {
  affichage: 'resultats' | 'classement'
  top: LigneClassement[] // 5 places au plus, 3 sous dix participants, jamais un score de 0
  nb_classes: number
}

/** Participant, mode compétition. `points_derniere_question` : null pendant la question. */
export interface MonClassement {
  score: number
  rang: number
  nb_classes: number
  points_derniere_question: number | null
}

/** « 2 340 » : espace insécable comme séparateur de milliers. */
export function formaterScore(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')
}

/** Parcours personnel, côté participant uniquement, en état « bilan » ou « terminee ». Jamais affiché sur l'écran projeté. */
export interface MonScore {
  questions_posees: number
  reponses_donnees: number
  /** Ateliers : étapes proposées et étapes faites (absents tant que la base n'est pas à jour). */
  etapes_posees?: number
  etapes_faites?: number
  qcm_poses: number
  qcm_justes: number
  qcm_presque: number
  contribution: number
}

/** Proposition de rapport par email (état « bilan » ou « terminee », vue participant). */
export interface EtatRapport {
  propose: boolean
  newsletter_proposee: boolean
  url_confidentialite: string | null
  deja_demande: boolean
  /** Ex. « j***@revolia.be » */
  email_masque: string | null
}

export interface EtatSession {
  maintenant: string
  session_id: string
  titre: string
  code: string
  etat: NomEtat
  mode_tables: boolean
  /** Charte figée au lancement (null = REVOLia). Le détail est lu par HabillageSession. */
  charte?: unknown | null
  /** Le formateur montre une slide : les téléphones invitent à regarder l'écran. */
  sur_diapos?: boolean
  nb_questions: number
  nb_participants: number
  jauge: Jauge
  moi?: { participant_id: string; pseudo: string; table_id: string | null } // participant seulement
  question?: QuestionCourante
  a_repondu?: boolean // participant seulement (question ouverte à réponses multiples : a atteint le maximum)
  /** Participant, question ouverte en cours : mes textes déjà envoyés, dans l'ordre. */
  mes_reponses?: string[]
  /** Participant, pendant la discussion et le deuxième vote : son premier choix. */
  mon_premier_vote?: number | null
  /** Formateur, pendant la discussion. */
  premier_vote?: PremierVote
  resultats?: ResultatsQuestion
  /** Formateur : une question fermée précède la question affichée (bouton « Question précédente »). */
  a_question_precedente?: boolean
  /** Mode compétition seulement. */
  competition?: EtatCompetition
  /** Participant, mode compétition seulement. */
  mon_classement?: MonClassement
  /** Message de célébration à afficher (état « résultats », question choisie par le formateur), sinon null. */
  celebration?: string | null
  bilan?: Bilan
  mon_score?: MonScore | null // participant seulement (bilan / terminee) ; peut être absent
  /** Participant, bilan / terminee : rapport par email (absent sinon). */
  rapport?: EtatRapport
  /** Atelier courant : répartition collective par étape. */
  atelier?: EtatAtelier
  /** Rendu choisi par le formateur pour être projeté. Jamais de pseudo. */
  rendu_projete?: { texte: string; etape_titre: string } | null
  ma_progression?: MaProgression | null // participant seulement
  mes_rendus?: Record<string, string> | null // participant seulement : id d'étape -> texte
}

export interface ParticipantListe {
  id: string
  pseudo: string
}

export function lettre(indice: number): string {
  return String.fromCharCode(65 + indice)
}

/** « Je devine », « Je pense que oui », « Aucun doute » : valeurs 1, 2 et 3. */
export const CERTITUDES = ['Je devine', 'Je pense que oui', 'Aucun doute']
/** Durée indicative de la discussion (rien ne se ferme à la fin : le formateur garde la main). */
export const DUREE_DISCUSSION = 120
export const finDiscussion = (q: QuestionCourante | undefined): string | null =>
  q?.phase === 'discussion' && q.phase_le ? new Date(lireDate(q.phase_le) + DUREE_DISCUSSION * 1000).toISOString() : null

// --- Le hook : l'état complet de la session, toujours à jour ---------------------------------
//
// Règle d'or : on ne reconstruit JAMAIS l'état à partir d'un événement temps réel.
// Un événement veut seulement dire « quelque chose a changé » : on rappelle etat_session.
// On rappelle aussi au retour du réseau, au retour au premier plan, à la reprise du canal,
// et toutes les 10 secondes par sécurité. Jamais plus d'un appel toutes les 500 ms.

const DELAI_MINIMUM_MS = 500
const FILET_DE_SECURITE_MS = 10_000

interface Options {
  presentateur?: boolean // le présentateur suit aussi les arrivées et les réponses
  /** Projection : page rechargée sans connexion, reprendre la copie gardée sur l'ordinateur (secours.ts). */
  secours?: boolean
}

export function useEtatSession(sessionId: string | undefined, options: Options = {}) {
  const presentateur = options.presentateur ?? false
  const secours = options.secours ?? false
  const [etat, setEtat] = useState<EtatSession | null>(null)
  const [participants, setParticipants] = useState<ParticipantListe[]>([])
  const [decalage, setDecalage] = useState(0) // heure du serveur − heure du téléphone, en ms
  const [erreur, setErreur] = useState<string | null>(null)
  const [exclu, setExclu] = useState(false) // participant retiré par le formateur (le serveur ne le connaît plus)
  const [connexionPerdue, setConnexionPerdue] = useState(false)
  const demanderRef = useRef<() => void>(() => {})

  useEffect(() => {
    if (!sessionId) return
    setEtat(null)
    setErreur(null)

    let actif = true
    let numeroAppel = 0 // pour ignorer une réponse arrivée en retard
    let dernierNumeroApplique = 0
    let dernierAppel = 0
    let minuteur: number | undefined
    let appelEnEchec = false
    let canalEnEchec = false

    function majIndicateur() {
      if (actif) setConnexionPerdue(appelEnEchec || canalEnEchec || !navigator.onLine)
    }

    async function charger() {
      dernierAppel = Date.now()
      const mien = ++numeroAppel
      const debut = Date.now()
      try {
        const [donnees, liste] = await Promise.all([
          appelerRpc<EtatSession>('etat_session', { p_session: sessionId, p_vue: presentateur ? 'auto' : 'participant' }),
          presentateur ? lireParticipants(sessionId!) : Promise.resolve(null),
        ])
        if (!actif || mien < dernierNumeroApplique) return
        dernierNumeroApplique = mien
        // On suppose que la réponse a mis autant de temps à venir qu'à partir : heure du serveur = milieu de l'appel.
        const milieu = (debut + Date.now()) / 2
        setDecalage(lireDate(donnees.maintenant) - milieu)
        setEtat(donnees)
        if (liste) setParticipants(liste)
        setErreur(null)
        setExclu(false)
        appelEnEchec = false
      } catch (e) {
        if (!actif) return
        if (estErreurReseau(e)) {
          appelEnEchec = true // on garde l'ancien état affiché et on réessaiera
        } else {
          appelEnEchec = false
          setErreur(messageErreur(e))
          setExclu(!presentateur && codeErreur(e) === '42501' && /ne participes pas/.test((e as { message?: string }).message ?? ''))
        }
      }
      majIndicateur()
    }

    // Regroupe les demandes : au plus un appel toutes les 500 ms.
    function demander() {
      if (minuteur !== undefined) return
      const attente = Math.max(0, DELAI_MINIMUM_MS - (Date.now() - dernierAppel))
      minuteur = window.setTimeout(() => {
        minuteur = undefined
        void charger()
      }, attente)
    }
    demanderRef.current = demander

    // Temps réel
    const nomCanal = `session-${sessionId}-${Math.random().toString(36).slice(2)}`
    let canal = supabase.channel(nomCanal).on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'sessions', filter: `id=eq.${sessionId}` },
      demander,
    )
    if (presentateur) {
      canal = canal
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'participants', filter: `session_id=eq.${sessionId}` },
          demander,
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'reponses', filter: `session_id=eq.${sessionId}` },
          demander,
        )
        // Deuxième vote : il remplace le premier, la ligne existe déjà
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'reponses', filter: `session_id=eq.${sessionId}` },
          demander,
        )
    }
    // Ateliers : l'écran projeté suit la progression ; chaque téléphone suit la sienne (la sécurité de la base ne lui envoie que ses lignes).
    canal = canal.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'progression_atelier', filter: `session_id=eq.${sessionId}` },
      demander,
    )
    canal.subscribe((statut) => {
      if (!actif) return
      if (statut === 'SUBSCRIBED') {
        canalEnEchec = false
        majIndicateur()
        demander() // reprise du canal : des événements ont pu être manqués
      } else if (statut === 'CHANNEL_ERROR' || statut === 'TIMED_OUT' || statut === 'CLOSED') {
        canalEnEchec = true
        majIndicateur()
      }
    })

    // Autres raisons de recharger
    const auRetourDuReseau = () => {
      majIndicateur()
      demander()
    }
    const auRetourAuPremierPlan = () => {
      if (document.visibilityState === 'visible') demander()
    }
    window.addEventListener('online', auRetourDuReseau)
    window.addEventListener('offline', majIndicateur)
    document.addEventListener('visibilitychange', auRetourAuPremierPlan)
    const filet = window.setInterval(demander, FILET_DE_SECURITE_MS)

    void charger()
    if (secours) {
      void secoursSession(sessionId).then((copie) => {
        if (!actif || !copie || dernierNumeroApplique > 0) return
        setDecalage(copie.decalage)
        setEtat(copie.etat)
        setParticipants(copie.participants)
        appelEnEchec = true
        majIndicateur()
      })
    }

    return () => {
      actif = false
      window.clearTimeout(minuteur)
      window.clearInterval(filet)
      window.removeEventListener('online', auRetourDuReseau)
      window.removeEventListener('offline', majIndicateur)
      document.removeEventListener('visibilitychange', auRetourAuPremierPlan)
      void supabase.removeChannel(canal)
    }
  }, [sessionId, presentateur, secours])

  const recharger = useCallback(() => demanderRef.current(), [])

  return { etat, participants, decalage, erreur, exclu, connexionPerdue, recharger }
}

async function lireParticipants(sessionId: string): Promise<ParticipantListe[]> {
  const { data, error } = await supabase
    .from('participants')
    .select('id, pseudo')
    .eq('session_id', sessionId)
    .order('rejoint_le')
  if (error) throw error
  return data ?? []
}
