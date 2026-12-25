import { appelerRpc } from './api'
import { ajouterContact, changerFormateur, reglerContact, type BilanContact, type ChoixContact } from './suivi'

// Connecteur d'administration (Claude, ChatGPT), réservé à l'administrateur : docs/SPEC-CONNECTEUR-ADMINISTRATION.md.
export const ADRESSE_ADMINISTRATION = 'https://quiz.revolia.be/mcp-administration'

export interface EtatAdministrationIA {
  /** Applications autorisées à administrer (identifiant OAuth). */
  applications: string[]
  /** Organismes dont les participants sont accessibles à l'IA. */
  organismes: string[]
  /** Demandes déposées par Claude ou ChatGPT, à confirmer ici. */
  demandes?: DemandeIA[]
}

type ActionDemande =
  | 'ajouter'
  | 'corriger'
  | 'retirer'
  | 'responsable_ajouter'
  | 'responsable_remplacer'
  | 'acces_couper'
  | 'acces_rendre'
  | 'formateur_inviter'
  | 'formateur_attribuer'

/** Le résumé et les effets sont écrits par la base, jamais par l'IA. */
export interface DemandeIA {
  id: string
  action: ActionDemande
  application: string
  resume: string
  effets: string[]
  cree_le: string
  expire_le: string
}

export interface ActionIA {
  id: number
  le: string
  application: string
  action: 'lecture' | 'complete' | ActionDemande
  /** `confirmee` : seulement pour une demande confirmée (vrai) ou refusée (faux) dans REVOLia Live. */
  details: { confirmee?: boolean; nombre?: number; avec_emails?: boolean; ajoutes?: number; deja?: number; emails?: number; valeur?: boolean }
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

// --- Demandes à confirmer ---
type Suite =
  | { fait: true; invite?: string }
  | { fait: false; seance: string; formateur: string | null }
  | { fait: false; organisme: string; seances: string[]; personne: ChoixContact; ancien: { id: string; nom: string; a_couper: boolean } | null }

const clore = (id: string, faite: boolean) => appelerRpc<void>('admin_ia_clore_demande', { p_demande: id, p_faite: faite })
export const refuserDemande = (id: string) => clore(id, false)

export interface DemandeFaite {
  /** Adresse invitée : son lien d'invitation reste à copier. */
  invite?: string
  /** Notion a été modifié : l'application doit le relire. */
  notion?: boolean
  bilan?: BilanContact
  coupe?: string
}

/**
 * Le clic de l'administrateur. La base fait tout ce qui vit chez elle ; ce qui s'écrit dans Notion passe par les mêmes
 * fonctions que les boutons de la console, puis la demande est close. En cas d'échec, elle reste là et on peut recommencer.
 * `fiche` : fiche Notion à utiliser quand l'adresse y existe déjà (voir FicheExistante).
 */
export async function confirmerDemande(id: string, fiche?: string): Promise<DemandeFaite> {
  const s = await appelerRpc<Suite>('admin_ia_confirmer_demande', { p_demande: id })
  if (s.fait) return { invite: s.invite }
  if ('seance' in s) {
    await changerFormateur(s.seance, s.formateur)
    await clore(id, true)
    return { notion: true }
  }
  const bilan = await ajouterContact(s.organisme, s.seances, fiche ? { notion_id: fiche } : s.personne)
  if (bilan.echecs.length > 0) {
    const garde = s.ancien?.a_couper ? ` ${s.ancien.nom} garde son accès pour l’instant.` : ''
    throw new Error(`Pas enregistré pour : ${bilan.echecs.map((e) => `${e.titre} (${e.raison})`).join(', ')}.${garde} Confirme à nouveau dans un instant.`)
  }
  // L'ancien responsable est coupé seulement quand le nouveau est en place partout.
  if (s.ancien?.a_couper) await reglerContact(s.ancien.id, false)
  await clore(id, true)
  return { notion: true, bilan, coupe: s.ancien?.a_couper ? s.ancien.nom : undefined }
}

const PHRASES_DEMANDES: Record<ActionDemande, string> = {
  ajouter: 'Ajout de participants',
  corriger: 'Correction d’une fiche',
  retirer: 'Retrait d’un participant',
  responsable_ajouter: 'Ajout d’un responsable',
  responsable_remplacer: 'Remplacement d’un responsable',
  acces_couper: 'Accès d’un responsable coupé',
  acces_rendre: 'Accès d’un responsable rendu',
  formateur_inviter: 'Invitation d’un formateur',
  formateur_attribuer: 'Formateur d’une séance changé',
}

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`

/** Ce que l'IA a fait, en une phrase. */
export function phraseActionIA({ action, details: d }: Pick<ActionIA, 'action' | 'details'>): string {
  if (d.confirmee !== undefined && action !== 'lecture' && action !== 'complete') return `${PHRASES_DEMANDES[action]} : ${d.confirmee ? 'confirmé par toi' : 'refusé par toi'}`
  if (action === 'lecture') return `Liste lue : ${pluriel(d.nombre ?? 0, 'personne', 'personnes')}, ${d.avec_emails ? 'avec' : 'sans'} les adresses`
  if (action === 'corriger') return 'Une fiche corrigée'
  if (action === 'complete') return d.valeur ? 'Liste déclarée complète' : 'Liste rouverte'
  const adresses = d.emails ? `, ${pluriel(d.emails, 'adresse complétée', 'adresses complétées')}` : ''
  return `${pluriel(d.ajoutes ?? 0, 'personne ajoutée', 'personnes ajoutées')}${adresses}`
}
