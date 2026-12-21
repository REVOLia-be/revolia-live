// Suivi client (organismes de formation) : contrat avec la base, voir docs/SPEC-SUIVI-CLIENT.md.
import { appelerRpc } from './api'
import { supabase } from './supabase'

// Adresse publique des pages de suivi. Les mêmes pages répondent aussi sur quiz.revolia.be/suivi.
export const ADRESSE_SUIVI = (import.meta.env.VITE_SUIVI_URL as string | undefined) ?? 'https://suivi.revolia.be'

// Le site est-il ouvert sur l'adresse du suivi (suivi.revolia.be) ?
export function estSiteSuivi(hote = typeof window === 'undefined' ? '' : window.location.hostname): boolean {
  return hote.startsWith('suivi.')
}

export type StatutClient = 'confirmee' | 'realisee' | 'annulee'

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
const CLE_CONNEXION = 'revolia-suivi-connexion'

export function connexionEnregistree(): string | null {
  try {
    return localStorage.getItem(CLE_CONNEXION)
  } catch {
    return null
  }
}
function enregistrerConnexion(jeton: string | null) {
  try {
    if (jeton) localStorage.setItem(CLE_CONNEXION, jeton)
    else localStorage.removeItem(CLE_CONNEXION)
  } catch {
    /* stockage indisponible (navigation privée stricte) : connexion le temps de la page */
  }
}

// Préfixe des pages : « / » sur suivi.revolia.be, « /suivi/ » ailleurs.
export const racineSuivi = () => (estSiteSuivi() ? '/' : '/suivi/')

export async function demanderLien(email: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('suivi-acces', { body: { email } })
  if (error) {
    let message = "La demande n'a pas pu partir. Vérifiez votre connexion et réessayez."
    try {
      const corps = await (error as { context?: Response }).context?.json()
      if (corps?.erreur) message = corps.erreur
    } catch {
      /* corps illisible : message par défaut */
    }
    throw new Error(message)
  }
  return (data as { message?: string })?.message ?? 'Si votre adresse est connue, vous allez recevoir un email avec votre lien.'
}

export async function ouvrirLien(jetonLien: string): Promise<void> {
  const connexion = await appelerRpc<string>('suivi_ouvrir_lien', { p_jeton: jetonLien })
  enregistrerConnexion(connexion)
}

export const lireSuivi = (connexion: string) => appelerRpc<PageSuivi>('suivi_mon_suivi', { p_connexion: connexion })

export async function seDeconnecter(connexion: string | null): Promise<void> {
  enregistrerConnexion(null)
  if (connexion) await appelerRpc<void>('suivi_se_deconnecter', { p_connexion: connexion }).catch(() => undefined)
}
export const oublierConnexion = () => enregistrerConnexion(null)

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
}

export interface TableauSuivi {
  derniere_synchro: { commence_le: string; termine_le: string | null; reussie: boolean | null; nb_lignes: number | null; message: string | null } | null
  derniere_reussie: string | null
  organismes: OrganismeAdmin[]
  sans_organisme: SeanceAdmin[]
}

export const lireTableau = () => appelerRpc<TableauSuivi>('suivi_admin_tableau')
export const reglerOrganisme = (id: string, suiviClient: boolean, modeEmail: ModeEmail) =>
  appelerRpc<void>('suivi_admin_regler_organisme', { p_organisme: id, p_suivi_client: suiviClient, p_mode_email: modeEmail })
export const reglerContact = (id: string, acces: boolean) =>
  appelerRpc<void>('suivi_admin_regler_contact', { p_contact: id, p_acces: acces })
export const deconnecterContact = (id: string) => appelerRpc<void>('suivi_admin_deconnecter', { p_contact: id })

// Aperçu administrateur de la page d'une personne (« Voir sa page »).
export const lirePageContactAdmin = (id: string) =>
  appelerRpc<PageSuivi & { peut_se_connecter: boolean }>('suivi_admin_page_contact', { p_contact: id })

// --- Emails aux interlocuteurs (jalon 2) ---
export type TypeEmail = 'confirmation' | 'rappel_j7' | 'rappel_j2' | 'modification' | 'annulation'

export const LIBELLES_EMAIL: Record<TypeEmail, string> = {
  confirmation: 'Confirmation',
  rappel_j7: 'Rappel J-7',
  rappel_j2: 'Rappel J-2',
  modification: 'Modification',
  annulation: 'Annulation',
}

export interface EmailAdmin {
  id: string
  type: TypeEmail
  statut: 'a_valider' | 'programme' | 'en_cours' | 'envoye' | 'erreur' | 'ecarte'
  envoyer_apres?: string
  quand?: string
  organisme: string | null
  contact: string | null
  email: string | null
  raison?: string | null
  bloque?: string | null
  erreur?: string | null
  seances: { titre: string; debut: string | null }[] | null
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
export const apercuEmail = (id: string) =>
  appelerEmails<{ sujet: string; html: string; a: string | null; repondre_a: string | null; copie_cachee: string | null; bloque: string | null }>(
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

export const seanceAnnulee = (s: SeanceAdmin) => s.statut_client === 'annulee' || /^annul/i.test(s.statut_notion)

// --- Affichage des dates (heure belge, quel que soit le fuseau de l'appareil) ---
const FUSEAU = 'Europe/Brussels'

export function jourLong(iso: string | null): string {
  if (!iso) return 'Date à confirmer'
  const d = new Date(iso)
  const t = d.toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: FUSEAU })
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export function jourCourt(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('fr-BE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: FUSEAU })
}

const heureTexte = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit', timeZone: FUSEAU }).replace(':', 'h')

export function horaire(s: { debut: string | null; fin: string | null; horaire_a_confirmer: boolean }): string {
  if (!s.debut || s.horaire_a_confirmer) return 'Horaire à confirmer'
  return s.fin ? `${heureTexte(s.debut)} – ${heureTexte(s.fin)}` : `À partir de ${heureTexte(s.debut)}`
}

// « jusqu'à 15 » quand le nombre n'est pas encore connu (décision de JF du 20/12/2026).
export function participantsPrevus(n: number | null): string {
  if (n === null || n === undefined) return 'Jusqu’à 15 participants'
  return n === 1 ? '1 participant prévu' : `${n} participants prévus`
}

export const LIBELLES_STATUT: Record<StatutClient, string> = {
  confirmee: 'Confirmée',
  realisee: 'Réalisée',
  annulee: 'Annulée',
}

// Regroupe les séances par séquence (dans l'ordre de la première séance de chaque groupe).
export interface Groupe<T> {
  cle: string
  titre: string | null
  seances: T[]
}
export function regrouper<T extends { id: string; sequence_id: string | null; sequence: string | null }>(seances: T[]): Groupe<T>[] {
  const groupes: Groupe<T>[] = []
  const index = new Map<string, Groupe<T>>()
  for (const s of seances) {
    const cle = s.sequence_id ?? `seule-${s.id}`
    let g = index.get(cle)
    if (!g) {
      g = { cle, titre: s.sequence_id ? s.sequence : null, seances: [] }
      index.set(cle, g)
      groupes.push(g)
    }
    g.seances.push(s)
  }
  return groupes
}
