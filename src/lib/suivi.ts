// Suivi client (organismes de formation) : contrat avec la base, voir docs/SPEC-SUIVI-CLIENT.md.
import { appelerRpc } from './api'
import { supabase } from './supabase'
import type { ListeParticipants } from './participants'
import type { StatutClient } from './suiviVues'

// Dates, regroupements, calendrier et exports : sans accès au serveur, testés par scripts/test-suivi-vues.mjs.
export * from './suiviVues'

// Adresse publique des pages de suivi. Les mêmes pages répondent aussi sur quiz.revolia.be/suivi.
export const ADRESSE_SUIVI = (import.meta.env.VITE_SUIVI_URL as string | undefined) ?? 'https://suivi.revolia.be'

// Le site est-il ouvert sur l'adresse du suivi (suivi.revolia.be) ?
export function estSiteSuivi(hote = typeof window === 'undefined' ? '' : window.location.hostname): boolean {
  return hote.startsWith('suivi.')
}

export interface SeanceClient {
  id: string
  titre: string
  sequence: string | null
  sequence_id: string | null
  statut: StatutClient
  debut: string | null
  fin: string | null
  horaire_a_confirmer: boolean
  lieu: string | null
  en_ligne: boolean
  participants_prevus: number | null
  inscriptions_par: 'client' | 'revolia' | null
  numero_po: string | null
}

export interface OrganismeClient {
  nom: string
  seances: SeanceClient[]
}

export interface PageSuivi {
  personne: string
  email: string
  maintenant: string
  mis_a_jour_le: string | null
  organismes: OrganismeClient[]
}

// --- Connexion du client : lien reçu par email (15 min, une fois) → connexion de 30 jours ---
// Seule la connexion est gardée sur l'appareil ; le serveur n'en connaît que l'empreinte.
// Deux espaces, deux connexions : le suivi d'un organisme et « Mes formations » d'un participant.
const CLES = { responsable: 'revolia-suivi-connexion', participant: 'revolia-participant-connexion' } as const
export type Espace = keyof typeof CLES

export function connexionEnregistree(espace: Espace = 'responsable'): string | null {
  try {
    return localStorage.getItem(CLES[espace])
  } catch {
    return null
  }
}
function enregistrerConnexion(espace: Espace, jeton: string | null) {
  try {
    if (jeton) localStorage.setItem(CLES[espace], jeton)
    else localStorage.removeItem(CLES[espace])
  } catch {
    /* stockage indisponible (navigation privée stricte) : connexion le temps de la page */
  }
}

// Préfixe des pages : « / » sur suivi.revolia.be, « /suivi/ » ailleurs.
export const racineSuivi = () => (estSiteSuivi() ? '/' : '/suivi/')

// Fonction Edge « suivi-acces » : la seule qui envoie un email depuis ces pages.
async function appelerAcces(corps: Record<string, unknown>): Promise<{ message?: string }> {
  const { data, error } = await supabase.functions.invoke('suivi-acces', { body: corps })
  if (error) {
    let message = "La demande n'a pas pu partir. Vérifiez votre connexion et réessayez."
    try {
      const recu = await (error as { context?: Response }).context?.json()
      if (recu?.erreur) message = recu.erreur
    } catch {
      /* corps illisible : message par défaut */
    }
    throw new Error(message)
  }
  return data as { message?: string }
}

export const demanderLien = async (email: string): Promise<string> =>
  (await appelerAcces({ email }))?.message ?? 'Si votre adresse est connue, vous allez recevoir un email avec votre lien.'

/** Le lien reçu par email ouvre les espaces de cette adresse. L'espace qu'elle n'a pas est fermé sur cet appareil. */
export async function ouvrirLien(jetonLien: string): Promise<void> {
  const acces = await appelerRpc<Record<Espace, string | null>>('suivi_ouvrir_acces', { p_jeton: jetonLien })
  enregistrerConnexion('responsable', acces.responsable)
  enregistrerConnexion('participant', acces.participant)
}

export const lireSuivi = (connexion: string) => appelerRpc<PageSuivi>('suivi_mon_suivi', { p_connexion: connexion })

export const oublierConnexion = (espace: Espace) => enregistrerConnexion(espace, null)
/** Ferme les deux espaces sur cet appareil. */
export async function seDeconnecter(): Promise<void> {
  const responsable = connexionEnregistree('responsable')
  const participant = connexionEnregistree('participant')
  oublierConnexion('responsable')
  oublierConnexion('participant')
  await Promise.allSettled([
    responsable && appelerRpc<void>('suivi_se_deconnecter', { p_connexion: responsable }),
    participant && appelerRpc<void>('suivi_participant_se_deconnecter', { p_connexion: participant }),
  ])
}

// --- Participants : inscription par le lien commun d'une formation, puis « Mes formations » (docs/SPEC-PARTICIPANTS.md) ---
export interface FormationInscription {
  organisme: string
  titre: string
  jours: { titre: string; debut: string | null; fin: string | null; horaire_a_confirmer: boolean }[]
}
export type PageInscription = { etat: 'ferme' } | ({ etat: 'ouvert' | 'complet' } & FormationInscription)
export type DemandeInscription = FormationInscription & { prenom: string; nom: string; email: string }
export type SeanceParticipant = Pick<SeanceClient, 'id' | 'titre' | 'sequence' | 'statut' | 'debut' | 'fin' | 'horaire_a_confirmer' | 'lieu' | 'en_ligne'> & {
  organisme: string
  /** Lien de la réunion en ligne, pour les personnes inscrites seulement. */
  lien: string | null
}
export interface PageParticipant {
  email: string
  seances: SeanceParticipant[]
}

export const adresseInscription = (jeton: string) => `${ADRESSE_SUIVI}/inscription/${jeton}`
export const lireInscription = (jeton: string) => appelerRpc<PageInscription>('suivi_inscription_lire', { p_jeton: jeton })
export const demanderInscription = async (inscription: { jeton: string; prenom: string; nom: string; email: string }): Promise<void> => {
  await appelerAcces({ inscription })
}
export const relireInscription = (jeton: string) => appelerRpc<DemandeInscription>('suivi_inscription_relire', { p_jeton: jeton })
/** Faux : l'adresse sert déjà à une autre personne, inscrite sans accès à « Mes formations ». */
export async function confirmerInscription(jeton: string): Promise<boolean> {
  const { connexion } = await appelerRpc<{ connexion: string | null }>('suivi_inscription_confirmer', { p_jeton: jeton })
  if (connexion) enregistrerConnexion('participant', connexion)
  return connexion !== null
}
export const lireMesFormations = (connexion: string) => appelerRpc<PageParticipant>('suivi_mes_formations', { p_connexion: connexion })

// --- Abonnement agenda : une adresse secrète par agenda, montrée une seule fois ---
export type TypeAgenda = 'google' | 'outlook' | 'apple' | 'autre'
export const LIBELLES_AGENDA: Record<TypeAgenda, string> = { google: 'Google Agenda', outlook: 'Outlook', apple: 'Apple', autre: 'Autre' }
export interface AgendaAbonne {
  id: string
  type: TypeAgenda
  cree_le: string
  derniere_lecture_le: string | null
}
export interface AccesAgendas {
  lire: () => Promise<AgendaAbonne[]>
  /** Renvoie l'adresse à ajouter dans l'agenda. */
  creer: (type: TypeAgenda) => Promise<string>
  arreter: (id: string) => Promise<void>
}
const adresseAgenda = (jeton: string) => `${ADRESSE_SUIVI}/agenda/${jeton}.ics`
// Interlocuteur d'un organisme, connecté à la page de suivi.
export const agendasClient = (connexion: string): AccesAgendas => ({
  lire: () => appelerRpc('suivi_mes_agendas', { p_connexion: connexion }),
  creer: async (type) => adresseAgenda(await appelerRpc<string>('suivi_creer_agenda', { p_connexion: connexion, p_type: type })),
  arreter: (id) => appelerRpc('suivi_arreter_agenda', { p_connexion: connexion, p_agenda: id }),
})
// Formateur connecté à son espace.
export const AGENDAS_FORMATEUR: AccesAgendas = {
  lire: () => appelerRpc('suivi_formateur_agendas'),
  creer: async (type) => adresseAgenda(await appelerRpc<string>('suivi_formateur_creer_agenda', { p_type: type })),
  arreter: (id) => appelerRpc('suivi_formateur_arreter_agenda', { p_agenda: id }),
}

// --- « Mon planning » du formateur : les séances confirmées qui lui sont attribuées ---
export interface SeanceFormateur {
  id: string
  titre: string
  organisme: string | null
  statut: StatutClient
  debut: string | null
  fin: string | null
  horaire_a_confirmer: boolean
  en_ligne: boolean
  lieu: string | null
  participants_prevus: number | null
}
export interface PlanningFormateur {
  email: string
  /** Faux : aucune fiche « Formateurs » de Notion ne porte l'adresse du compte. */
  relie: boolean
  maintenant: string
  mis_a_jour_le: string | null
  seances: SeanceFormateur[]
}
export const lirePlanning = () => appelerRpc<PlanningFormateur>('suivi_mon_planning')

// Jours indiqués par le formateur, « 2027-01-14 » → marque. Un jour absent veut dire « pas indiqué ».
export type EtatJour = 'libre' | 'reserve'
export const LIBELLES_JOUR: Record<EtatJour, string> = { libre: 'Libre', reserve: 'Réservé à REVOLia' }
export const lireMesJours = () => appelerRpc<Record<string, EtatJour>>('suivi_mes_jours')
export const marquerJour = (jour: string, etat: EtatJour | null) => appelerRpc<void>('suivi_marquer_jour', { p_jour: jour, p_etat: etat })
// Console : ce que chaque formateur (par identifiant) a indiqué pour le jour d'une séance.
export type FormateursDuJour = Record<string, { etat: EtatJour | null; occupe: boolean }>
export const lireFormateursDuJour = (seance: string) => appelerRpc<FormateursDuJour>('suivi_admin_formateurs_du_jour', { p_seance: seance })

export type Alerte = 'organisme_manquant' | 'organisme_a_verifier' | 'contact_manquant' | 'date_manquante' | 'horaire_manquant' | 'lieu_a_confirmer'

export const LIBELLES_ALERTES: Record<Alerte, string> = {
  organisme_manquant: 'Organisme manquant',
  organisme_a_verifier: 'Plusieurs organismes : à vérifier',
  contact_manquant: 'Pas de contact (ou pas d’email)',
  date_manquante: 'Date manquante',
  horaire_manquant: 'Horaire manquant',
  lieu_a_confirmer: 'Lieu à confirmer',
}

export interface SeanceAdmin extends Omit<SeanceClient, 'statut'> {
  notion_id: string
  statut_notion: string
  statut_client: StatutClient | null
  contact: { nom: string; email: string | null } | null
  contacts: { id: string; nom: string; email: string | null }[]
  formateurs: { id: string; nom: string }[]
  alertes: Alerte[]
}

export type ModeEmail = 'automatique' | 'a_valider' | 'jamais'

export interface OrganismeAdmin {
  id: string
  nom: string
  suivi_client: boolean
  mode_email: ModeEmail
  contacts: ContactAdmin[]
  seances: SeanceAdmin[]
}

export interface ContactAdmin {
  id: string
  nom: string
  email: string | null
  acces_coupe: boolean
  derniere_visite_le: string | null
  connexions_actives: number
  agendas_actifs: number
  agenda_lu_le: string | null
}

/** Contacts d'une séance qu'on peut vraiment prévenir : ceux dont l'accès n'est pas coupé. */
export const contactsActifs = (o: OrganismeAdmin | null, s: SeanceAdmin) =>
  s.contacts.filter((c) => !o?.contacts.some((x) => x.id === c.id && x.acces_coupe))

export interface FormateurAdmin {
  id: string
  nom: string
  email: string | null
  /** Reçoit un email 7 jours et 2 jours avant ses séances confirmées. */
  rappels: boolean
}

export interface TableauSuivi {
  derniere_synchro: { commence_le: string; termine_le: string | null; reussie: boolean | null; nb_lignes: number | null; message: string | null } | null
  derniere_reussie: string | null
  organismes: OrganismeAdmin[]
  sans_organisme: SeanceAdmin[]
  /** Vide tant que la base « Formateurs » de Notion n'est pas partagée avec l'application. */
  formateurs: FormateurAdmin[]
}

export const lireTableau = () => appelerRpc<TableauSuivi>('suivi_admin_tableau')
export const reglerOrganisme = (id: string, suiviClient: boolean, modeEmail: ModeEmail) =>
  appelerRpc<void>('suivi_admin_regler_organisme', { p_organisme: id, p_suivi_client: suiviClient, p_mode_email: modeEmail })
export const reglerContact = (id: string, acces: boolean) =>
  appelerRpc<void>('suivi_admin_regler_contact', { p_contact: id, p_acces: acces })
export const reglerFormateur = (id: string, rappels: boolean) =>
  appelerRpc<void>('suivi_admin_regler_formateur', { p_formateur: id, p_rappels: rappels })
export const deconnecterContact = (id: string) => appelerRpc<void>('suivi_admin_deconnecter', { p_contact: id })
export const arreterAgendasContact = (id: string) => appelerRpc<void>('suivi_admin_arreter_agendas', { p_contact: id })

// Aperçu administrateur de la page d'une personne (« Voir sa page »).
export const lirePageContactAdmin = (id: string) =>
  appelerRpc<PageSuivi & { peut_se_connecter: boolean }>('suivi_admin_page_contact', { p_contact: id })

// --- Emails aux interlocuteurs (jalon 2) ---
export type TypeEmail =
  | 'confirmation' | 'rappel_j7' | 'rappel_j2' | 'modification' | 'annulation'
  | 'formateur_j7' | 'formateur_j2' | 'formateur_modification' | 'formateur_annulation'
  | 'participant_inscription' | 'participant_j7' | 'participant_j2' | 'participant_modification' | 'participant_annulation'

export const LIBELLES_EMAIL: Record<TypeEmail, string> = {
  confirmation: 'Confirmation',
  rappel_j7: 'Rappel J-7',
  rappel_j2: 'Rappel J-2',
  modification: 'Modification',
  annulation: 'Annulation',
  formateur_j7: 'Formateur J-7',
  formateur_j2: 'Formateur J-2',
  formateur_modification: 'Formateur : changement',
  formateur_annulation: 'Formateur : annulation',
  participant_inscription: 'Participants : inscription',
  participant_j7: 'Participants J-7',
  participant_j2: 'Participants J-2',
  participant_modification: 'Participants : changement',
  participant_annulation: 'Participants : annulation',
}

export interface EmailAdmin {
  id: string
  type: TypeEmail
  statut: 'a_valider' | 'programme' | 'en_cours' | 'envoye' | 'erreur' | 'ecarte'
  envoyer_apres?: string
  quand?: string
  organisme: string | null
  /** Email à des participants : « 12 participants ». */
  contact: string | null
  /** Adresses qui ne marchent pas (emails aux participants). */
  injoignables?: number
  email: string | null
  raison?: string | null
  bloque?: string | null
  erreur?: string | null
  seances: { id?: string; titre: string; debut: string | null }[] | null
  /** Email écarté qui peut encore revenir « à valider ». */
  reprenable?: boolean
}

export interface ReglagesEmails {
  repondre_a: string | null
  copie_cachee: string | null
  signature: string
  emails_depuis: string
}

export interface EmailsSuivi {
  reglages: ReglagesEmails
  a_envoyer: EmailAdmin[]
  envoyes: EmailAdmin[]
}

export const lireEmails = () => appelerRpc<EmailsSuivi>('suivi_admin_emails')
export const reglerEmails = (repondreA: string, copieCachee: string, signature: string) =>
  appelerRpc<void>('suivi_admin_regler_emails', { p_repondre_a: repondreA, p_copie_cachee: copieCachee, p_signature: signature })

async function appelerEmails<T>(corps: Record<string, unknown>, defaut: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke('suivi-emails', { body: corps })
  if (error) {
    let message = defaut
    try {
      const r = await (error as { context?: Response }).context?.json()
      if (r?.erreur) message = r.erreur
    } catch {
      /* corps illisible : message par défaut */
    }
    throw new Error(message)
  }
  return data as T
}

// « Envoyer » : la base valide (et refuse si quelque chose bloque), puis l'email part tout de suite.
// Si l'envoi immédiat échoue, l'email reste programmé et part au prochain passage (15 minutes).
export async function envoyerEmail(id: string): Promise<{ envoye?: number; erreur?: number; bloque?: number }> {
  await appelerRpc<void>('suivi_admin_decider_email', { p_email: id, p_envoyer: true })
  return appelerEmails({ action: 'envoyer', ids: [id] }, 'L’email est validé mais n’a pas pu partir tout de suite : il partira au prochain passage.')
}
export const ecarterEmail = (id: string) => appelerRpc<void>('suivi_admin_decider_email', { p_email: id, p_envoyer: false })
/** Un email écarté redevient « à valider » : rien ne part sans une nouvelle décision. */
export const reprendreEmail = (id: string) => appelerRpc<void>('suivi_admin_reprendre_email', { p_email: id })
export const apercuEmail = (id: string) =>
  appelerEmails<{
    sujet: string
    html: string
    a: string | null
    repondre_a: string | null
    copie_cachee: string | null
    bloque: string | null
    /** Email à des participants : l'aperçu est celui de la première personne qui n'a pas encore reçu le sien. */
    personnes?: { nom: string; email: string; statut: 'envoye' | 'echec' | 'non_distribue' | 'ecarte' | null; erreur: string | null }[]
  }>(
    { action: 'apercu', id },
    'L’aperçu n’a pas pu être préparé. Réessaie dans un instant.',
  )
export const preparerEmails = () =>
  appelerEmails<{ prepares: number }>({ action: 'preparer' }, 'Les emails n’ont pas pu être préparés. Réessaie dans un instant.')

export async function synchroniserMaintenant(): Promise<{ seances: number; nouvelles: number }> {
  const { data, error } = await supabase.functions.invoke('synchro-notion', { body: {} })
  if (error) {
    // Message en français renvoyé par la fonction, s'il existe.
    let message = 'La synchronisation avec Notion a échoué. Réessaie dans un instant.'
    try {
      const corps = await (error as { context?: Response }).context?.json()
      if (corps?.erreur) message = corps.erreur
    } catch {
      /* corps illisible : message par défaut */
    }
    throw new Error(message)
  }
  return data as { seances: number; nouvelles: number }
}

// --- Contacts suivi écrits dans Notion (jalon 3, fonction Edge suivi-contacts) ---
export interface FicheContact {
  notion_id: string
  nom: string
  email: string | null
}
// Déjà connu de l'application, trouvé dans Notion, ou nouvelle fiche à créer.
export type ChoixContact = { id: string } | { notion_id: string } | { prenom: string; nom: string; email: string }

export interface BilanContact {
  fiche: FicheContact
  creee: boolean
  reussies: string[]
  echecs: { titre: string; raison: string }[]
}

// L'adresse existe déjà dans Notion : la fiche trouvée est proposée à la place.
export class FicheExistante extends Error {
  constructor(
    message: string,
    readonly fiche: FicheContact,
  ) {
    super(message)
  }
}

async function appelerContacts<T>(corps: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('suivi-contacts', { body: corps })
  if (error) {
    let r: { erreur?: string; existante?: FicheContact } | undefined
    try {
      r = await (error as { context?: Response }).context?.json()
    } catch {
      /* corps illisible : message par défaut */
    }
    if (r?.existante) throw new FicheExistante(r.erreur ?? 'Cette adresse existe déjà dans Notion.', r.existante)
    throw new Error(r?.erreur ?? 'La demande n’a pas abouti. Recharge la page pour voir ce qui a été enregistré.')
  }
  return data as T
}

export const chercherContacts = async (saisie: string) =>
  (await appelerContacts<{ fiches: FicheContact[] }>({ action: 'chercher', saisie })).fiches
export const ajouterContact = (organisme: string, seances: string[], contact: ChoixContact) =>
  appelerContacts<BilanContact>({ action: 'ajouter', organisme, seances, contact })
export const retirerContact = (organisme: string, seances: string[], id: string) =>
  appelerContacts<BilanContact>({ action: 'retirer', organisme, seances, contact: { id } })

// Formateur d'une séance : écrit dans le champ « Formateurs » de Notion (null = aucun).
export const changerFormateur = (seance: string, formateur: string | null) =>
  appelerContacts<{ ok: true }>({ action: 'formateur', seance, formateur })

export const seanceAnnulee = (s: Pick<SeanceAdmin, 'statut_client' | 'statut_notion'>) => s.statut_client === 'annulee' || /^annul/i.test(s.statut_notion)

// --- Liste des participants d'une formation (docs/SPEC-PARTICIPANTS.md) ---
export type ActionParticipants = 'lire' | 'ajouter' | 'corriger' | 'retirer' | 'remettre' | 'complete' | 'lien_creer' | 'lien_remplacer' | 'lien_arreter'
/** Null : les inscriptions ne sont pas activées pour cet organisme, rien à afficher. */
export type AccesParticipants = (seance: string, action?: ActionParticipants, donnees?: Record<string, unknown>) => Promise<ListeParticipants | null>
export const participantsClient =
  (connexion: string): AccesParticipants =>
  (seance, action = 'lire', donnees = {}) =>
    appelerRpc('suivi_participants_client', { p_connexion: connexion, p_seance: seance, p_action: action, p_donnees: donnees })
const participantsEquipe =
  (admin: boolean): AccesParticipants =>
  (seance, action = 'lire', donnees = {}) =>
    appelerRpc('suivi_participants_equipe', { p_seance: seance, p_admin: admin, p_action: action, p_donnees: donnees })
export const PARTICIPANTS_ADMIN = participantsEquipe(true)
export const PARTICIPANTS_FORMATEUR = participantsEquipe(false)

export interface InscriptionsAdmin {
  /** Organismes dont les inscriptions se font dans l'application. */
  organismes: string[]
  /** Emails à leurs participants. */
  emails: Record<string, ModeEmail>
  /** Leurs séances à venir. `lien_connu` : Zoom, Teams, Meet, Webex ou Circle. */
  seances: Record<string, { inscrits: number; complete: boolean; en_ligne: boolean; lien: string | null; lien_connu: boolean }>
}
export const lireInscriptions = () => appelerRpc<InscriptionsAdmin>('suivi_admin_inscriptions')
export const reglerInscriptions = (organisme: string, actif: boolean) =>
  appelerRpc<void>('suivi_admin_regler_inscriptions', { p_organisme: organisme, p_actif: actif })
export const reglerEmailsParticipants = (organisme: string, mode: ModeEmail) =>
  appelerRpc<void>('suivi_admin_regler_emails_participants', { p_organisme: organisme, p_mode: mode })
