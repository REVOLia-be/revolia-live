import { useSyncExternalStore } from 'react'
import { appelerRpc } from './api'

// Accueil d'un nouveau formateur : invitation (administration) et page « Bien démarrer ».
// Voir docs/SPEC-ACCUEIL-FORMATEURS.md.

export type EtapeAccueil = 'profil' | 'essai' | 'quiz' | 'agenda' | 'jours'
export type EtapesAccueil = Record<EtapeAccueil, boolean>

export interface Accueil {
  nom: string | null
  email: string
  /** Arrivé par une invitation : lui seul voit le rappel dans « Mes quiz ». */
  invite: boolean
  /** Une fiche « Formateurs » de Notion porte l'adresse du compte. */
  relie: boolean
  agenda_en_attente: boolean
  etapes: EtapesAccueil
}

export const nombreFaites = (e: EtapesAccueil) => Object.values(e).filter(Boolean).length
export const NOMBRE_ETAPES = 5

export async function lireAccueil(): Promise<Accueil> {
  const a = await appelerRpc<Accueil>('formateur_accueil')
  memoriserParcours(a.invite && nombreFaites(a.etapes) < NOMBRE_ETAPES)
  return a
}
export const confirmerProfil = (nom: string) => appelerRpc<void>('formateur_confirmer_profil', { p_nom: nom })

// Le menu met « Bien démarrer » en tête tant que le parcours n'est pas fini, sans relire le serveur à chaque page.
const CLE = 'revolia-live:accueil-en-cours'
const abonnes = new Set<() => void>()
function memoriserParcours(enCours: boolean) {
  try {
    if (enCours) localStorage.setItem(CLE, '1')
    else localStorage.removeItem(CLE)
  } catch {
    // Mémoire du navigateur refusée : le lien reste simplement en bas du menu.
  }
  abonnes.forEach((prevenir) => prevenir())
}
function parcoursEnCours(): boolean {
  try {
    return localStorage.getItem(CLE) === '1'
  } catch {
    return false
  }
}
function abonner(prevenir: () => void) {
  abonnes.add(prevenir)
  return () => void abonnes.delete(prevenir)
}
export const useParcoursEnCours = () => useSyncExternalStore(abonner, parcoursEnCours)

// --- Administration -----------------------------------------------------------------------

export interface FicheAInviter {
  id: string
  nom: string
  email: string | null
  rappels: boolean
}
export interface Invitation {
  id: string
  nom: string | null
  email: string
  cree_le: string
  /** Une fiche « Formateurs » de Notion porte cette adresse. */
  relie?: boolean
}
export interface AccueilAdmin {
  fiches: FicheAInviter[]
  invitations: Invitation[]
  /** Par identifiant de compte, seulement pour les personnes invitées. */
  parcours: Record<string, EtapesAccueil>
  /** Comptes invités dont l'adresse n'est sur aucune fiche Notion. */
  sans_fiche?: string[]
}
export const lireAccueilAdmin = () => appelerRpc<AccueilAdmin>('admin_accueil')
export const inviterFiche = (fiche: string, rappels: boolean) =>
  appelerRpc<void>('admin_inviter_formateur', { p_fiche: fiche, p_nom: null, p_email: null, p_rappels: rappels })
export const inviterAdresse = (nom: string, email: string) =>
  appelerRpc<void>('admin_inviter_formateur', { p_fiche: null, p_nom: nom, p_email: email, p_rappels: null })
export const annulerInvitation = (id: string) => appelerRpc<void>('admin_annuler_invitation', { p_invitation: id })

// L'adresse est placée après « # » : elle préremplit la page de connexion et n'est jamais envoyée au serveur web.
// Le lien ne donne aucun accès : il faut encore ouvrir l'email de connexion reçu à cette adresse.
export const lienInvitation = (email: string) => `${window.location.origin}/formateur/connexion#adresse=${encodeURIComponent(email)}`
export function adresseInvitee(hash: string): string {
  return new URLSearchParams(hash.replace(/^#/, '').replace(/\+/g, '%2B')).get('adresse')?.trim() ?? ''
}
