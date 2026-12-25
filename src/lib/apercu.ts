// Aperçu d'une question dans l'éditeur (Téléphone ou Projection).
//
// L'aperçu tourne dans une fenêtre isolée (iframe vers /formateur/apercu) : les vrais écrans du participant et de la
// projection y sont affichés avec un état de DÉMONSTRATION construit ici, sans aucun appel au serveur
// (appelerRpc y est bloqué), sans session, sans participant et avec une horloge figée.
// La bonne réponse n'est JAMAIS transmise : l'aperçu montre l'état « avant réponse », comme le voit la salle.
import type { QuestionEdition } from '../composants/edition/modele'
import { contenuPourApercu, estExercice } from './exercices'
import type { ChartesSession, OrganisateurSession } from './charte'
import type { EtatSession, QuestionCourante } from './session'
import type { ModeProjection } from './projection'

export type VueApercu = 'telephone' | 'projection'

export interface DonneesApercu {
  vue: VueApercu
  /** Projection seulement : mode clair ou foncé de l'aperçu (n'est pas mémorisé sur l'ordinateur). */
  mode: ModeProjection
  charte: ChartesSession | null
  organisateur: OrganisateurSession | null
  titre: string
  code: string
  numero: number
  total: number
  question: QuestionCourante
}

export const TYPE_MESSAGE_APERCU = 'revolia-apercu'
export const TYPE_MESSAGE_PRET = 'revolia-apercu-pret'

/** Question de l'éditeur → question telle que le serveur l'enverrait pendant le temps de réponse (sans solution). */
export function questionPourApercu(q: QuestionEdition, numero: number): QuestionCourante {
  const propositions = q.type === 'qcm' || q.type === 'qcm_multiple' || q.type === 'sondage' || q.type === 'sondage_multiple'
  const atelier = q.type === 'atelier'
  return {
    id: q.id,
    ordre: numero,
    type: q.type,
    enonce: q.enonce,
    image: q.image,
    images_choix: propositions && q.imagesChoix ? q.imagesChoix.map((c) => c || '') : null,
    choix: propositions ? q.choix : null,
    exercice: estExercice(q.type) && q.exercice ? contenuPourApercu(q.type, q.exercice) : null,
    phase: q.type === 'qcm' && q.deuxTours ? 'vote1' : null,
    libelle_min: q.type === 'echelle' ? q.libelleMin : null,
    libelle_max: q.type === 'echelle' ? q.libelleMax : null,
    duree_secondes: q.duree,
    // Les heures sont posées dans la fenêtre d'aperçu (son horloge figée) : voir etatPourApercu.
    ouverte_le: null,
    fin_reponses_le: null,
    nb_reponses: 0,
    nb_reponses_total: 0,
    max_reponses: q.type === 'ouverte' ? q.maxReponses : undefined,
    // Comme le serveur : seulement le NOMBRE de bonnes réponses, et seulement si le formateur l'annonce.
    nb_bonnes: q.type === 'qcm_multiple' && q.annoncerNombre ? q.bonnes.length : null,
    explication: atelier ? q.explication : null,
    etapes: atelier
      ? q.etapes.map((e, i) => ({
          id: e.id,
          ordre: i + 1,
          titre: e.titre,
          consigne: e.consigne,
          fichiers: e.fichiers,
          liens: e.liens,
          prompts: e.prompts,
          rendu_attendu: e.renduAttendu,
        }))
      : undefined,
  }
}

/** État de session de démonstration (personne dans la salle, jauge vide). */
export function etatPourApercu(d: DonneesApercu, instant: number): EtatSession {
  return {
    maintenant: new Date(instant).toISOString(),
    session_id: 'apercu',
    titre: d.titre,
    code: d.code || 'APERCU',
    etat: 'question',
    mode_tables: false,
    charte: null,
    nb_questions: Math.max(1, d.total),
    nb_participants: 0,
    jauge: { points: 0, maximum: 1 },
    moi: { participant_id: 'apercu', pseudo: 'Aperçu', table_id: null },
    question: {
      ...d.question,
      ouverte_le: d.question.type === 'atelier' ? null : new Date(instant).toISOString(),
      fin_reponses_le: d.question.type === 'atelier' ? null : new Date(instant + d.question.duree_secondes * 1000).toISOString(),
    },
    a_repondu: false,
    mes_reponses: [],
    ma_progression: d.question.type === 'atelier' ? { etape: 1, termine: false, bloque: false, en_route: true } : null,
    mes_rendus: {},
    atelier: d.question.type === 'atelier' ? { repartition: d.question.etapes?.map(() => 0) ?? [], ont_termine: 0, nb_bloques: 0 } : undefined,
  }
}
