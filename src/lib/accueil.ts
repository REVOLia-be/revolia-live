import { useSyncExternalStore } from 'react'
import { appelerRpc } from './api'

// Accueil d'un nouveau formateur : invitation (administration) et page « Bien démarrer ».
// Voir docs/SPEC-ACCUEIL-FORMATEURS.md.

export type EtapeAccueil = 'profil' | 'essai' | 'quiz' | 'repetition' | 'agenda' | 'jours'
export type EtapesAccueil = Record<EtapeAccueil, boolean>

export interface Accueil {
  nom: string | null
  email: string
  /** Arrivé par une invitation : lui seul voit le rappel dans « Mes présentations ». */
  invite: boolean
  /** Une fiche « Formateurs » de Notion porte l'adresse du compte. */
  relie: boolean
  agenda_en_attente: boolean
  /** « Ne plus afficher » : ni lien dans le menu, ni rappel. Choix gardé avec le compte. */
  masque?: boolean
  etapes: EtapesAccueil
}

/** Le parcours : ces trois étapes mènent à la première session. Le reste (nom, agenda, jours) concerne le compte. */
export const PARCOURS = ['essai', 'quiz', 'repetition'] as const satisfies readonly EtapeAccueil[]
export const NOMBRE_ETAPES = PARCOURS.length
export const nombreFaites = (e: EtapesAccueil) => PARCOURS.filter((cle) => e[cle]).length

export async function lireAccueil(): Promise<Accueil> {
  const a = await appelerRpc<Accueil>('formateur_accueil')
  memoriserPlace(a.masque ? 'masque' : a.invite && nombreFaites(a.etapes) < NOMBRE_ETAPES ? 'tete' : 'bas')
  return a
}
export const confirmerProfil = (nom: string) => appelerRpc<void>('formateur_confirmer_profil', { p_nom: nom })
export async function afficherAccueil(afficher: boolean): Promise<void> {
  await appelerRpc<void>('formateur_afficher_accueil', { p_afficher: afficher })
  await lireAccueil() // le menu suit tout de suite
}

// Place de « Bien démarrer » dans le menu : en tête tant que le parcours est en cours, en bas ensuite, ou masqué.
// Copie gardée dans le navigateur, pour ne pas relire le serveur à chaque page ; « Mes présentations » la remet à jour.
export type PlaceAccueil = 'tete' | 'bas' | 'masque'
const CLE = 'revolia-live:accueil-menu'
const abonnes = new Set<() => void>()
function memoriserPlace(place: PlaceAccueil) {
  try {
    localStorage.setItem(CLE, place)
  } catch {
    // Mémoire du navigateur refusée : le lien reste simplement en bas du menu.
  }
  abonnes.forEach((prevenir) => prevenir())
}
function placeMemorisee(): PlaceAccueil {
  try {
    const place = localStorage.getItem(CLE)
    return place === 'tete' || place === 'masque' ? place : 'bas'
  } catch {
    return 'bas'
  }
}
function abonner(prevenir: () => void) {
  abonnes.add(prevenir)
  return () => void abonnes.delete(prevenir)
}
export const usePlaceAccueil = () => useSyncExternalStore(abonner, placeMemorisee)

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
