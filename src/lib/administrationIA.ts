import { appelerRpc } from './api'

// Connecteur d'administration (Claude, ChatGPT), réservé à l'administrateur : docs/SPEC-CONNECTEUR-ADMINISTRATION.md.
export const ADRESSE_ADMINISTRATION = 'https://quiz.revolia.be/mcp-administration'

export interface EtatAdministrationIA {
  /** Applications autorisées à administrer (identifiant OAuth). */
  applications: string[]
  /** Organismes dont les participants sont accessibles à l'IA. */
  organismes: string[]
}

export interface ActionIA {
  id: number
  le: string
  application: string
  action: 'lecture' | 'ajouter' | 'corriger' | 'complete'
  details: { nombre?: number; avec_emails?: boolean; ajoutes?: number; deja?: number; emails?: number; valeur?: boolean }
  seance: string | null
  titre: string | null
  debut: string | null
  organisme: string | null
}

export const lireEtatIA = () => appelerRpc<EtatAdministrationIA>('admin_ia_etat')
export const reglerApplicationIA = (client: string, nom: string, autorisee: boolean) =>
  appelerRpc<void>('admin_ia_regler_application', { p_client: client, p_nom: nom, p_autorisee: autorisee })
export const reglerParticipantsIA = (organisme: string, actif: boolean) =>
  appelerRpc<void>('suivi_admin_regler_participants_ia', { p_organisme: organisme, p_actif: actif })
export const lireHistoriqueIA = () => appelerRpc<ActionIA[]>('admin_ia_historique')

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`

/** Ce que l'IA a fait, en une phrase. */
export function phraseActionIA({ action, details: d }: Pick<ActionIA, 'action' | 'details'>): string {
  if (action === 'lecture') return `Liste lue : ${pluriel(d.nombre ?? 0, 'personne', 'personnes')}, ${d.avec_emails ? 'avec' : 'sans'} les adresses`
  if (action === 'corriger') return 'Une fiche corrigée'
  if (action === 'complete') return d.valeur ? 'Liste déclarée complète' : 'Liste rouverte'
  const adresses = d.emails ? `, ${pluriel(d.emails, 'adresse complétée', 'adresses complétées')}` : ''
  return `${pluriel(d.ajoutes ?? 0, 'personne ajoutée', 'personnes ajoutées')}${adresses}`
}
