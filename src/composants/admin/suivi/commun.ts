import { useState } from 'react'
import { messageErreur } from '../../../lib/erreurs'
import {
  joursAvant,
  seanceAnnulee,
  type Alerte,
  type BilanContact,
  type EmailAdmin,
  type ModeEmail,
  type OrganismeAdmin,
  type SeanceAdmin,
  type TableauSuivi,
} from '../../../lib/suivi'

// Règles d'affichage communes aux vues de la console du suivi client.

export interface LigneSeance extends SeanceAdmin {
  organisme: OrganismeAdmin | null
  /** Ce qui empêche de prévenir le client (vide si l'organisme n'a pas de page de suivi). */
  manques: Alerte[]
  annulee: boolean
  /** À compléter maintenant : séance confirmée incomplète, ou séance sans organisme clair. */
  aCompleter: boolean
  /** Le client la voit-il sur sa page ? */
  visible: boolean
}

export function lignesSeances(t: TableauSuivi): LigneSeance[] {
  const ligne = (s: SeanceAdmin, organisme: OrganismeAdmin | null): LigneSeance => {
    const annulee = seanceAnnulee(s)
    // Sans page client, personne n'est à prévenir. Sans organisme, c'est lui qu'il faut corriger d'abord.
    const manques = !organisme ? s.alertes.filter((a) => a !== 'contact_manquant') : organisme.suivi_client ? s.alertes : []
    return {
      ...s,
      organisme,
      manques,
      annulee,
      aCompleter: !annulee && manques.length > 0 && (!organisme || s.statut_client === 'confirmee'),
      visible: Boolean(organisme?.suivi_client && s.statut_client),
    }
  }
  return [...t.organismes.flatMap((o) => o.seances.map((s) => ligne(s, o))), ...t.sans_organisme.map((s) => ligne(s, null))].sort((a, b) =>
    (a.debut ?? '9').localeCompare(b.debut ?? '9'),
  )
}

export const nomOrganisme = (o: OrganismeAdmin | null) => (o ? o.nom || 'Organisme sans nom' : 'Organisme à vérifier')

export function dansLesJours(s: LigneSeance, jours: number, maintenant: number): boolean {
  const n = joursAvant(s.debut, maintenant)
  return !s.annulee && n !== null && n >= 0 && n <= jours
}

export const MODES: { valeur: ModeEmail; libelle: string; court: string }[] = [
  { valeur: 'a_valider', libelle: 'À valider : je relis avant l’envoi', court: 'À valider' },
  { valeur: 'automatique', libelle: 'Automatique : confirmations et rappels partent seuls', court: 'Automatique' },
  { valeur: 'jamais', libelle: 'Jamais : aucun email, pas même une annulation', court: 'Jamais' },
]
export const modeCourt = (o: OrganismeAdmin) => (o.suivi_client ? (MODES.find((m) => m.valeur === o.mode_email)?.court ?? '—') : 'Jamais')

// Emails qui attendent une décision : à valider, ou refusés à l'envoi.
export const aDecider = (e: EmailAdmin) => e.statut === 'a_valider' || e.statut === 'erreur'

// Dans l'ordre où il faut les traiter : une annulation ou une modification d'abord (le client pourrait se déplacer pour rien), puis la date de la séance.
export function emailsADecider(emails: EmailAdmin[]): EmailAdmin[] {
  const urgent = (e: EmailAdmin) => (/annulation|modification/.test(e.type) ? 0 : 1)
  const jour = (e: EmailAdmin) => e.seances?.[0]?.debut ?? '9'
  return emails.filter(aDecider).sort((a, b) => urgent(a) - urgent(b) || jour(a).localeCompare(jour(b)))
}

export function dateHeure(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('fr-BE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' })
}

export const lienNotion = (id: string) => `https://www.notion.so/${id.replace(/-/g, '')}`

// Ce que les fiches peuvent demander à la page.
export interface Pilotage {
  recharger: () => Promise<void>
  /** Après une écriture dans Notion : relit la copie, prépare les emails, et résume ce qui s'est passé. */
  apresContact: (b: BilanContact, ajout: boolean) => Promise<string>
  /** Même chose après une autre écriture : complète `texte` avec ce qui s'est passé. */
  relireNotion: (texte: string) => Promise<string>
  ouvrir: (fiche: { seance: string } | { organisme: string; ajout?: string } | { email: string }) => void
  fermer: () => void
}

export function useAction(recharger: () => Promise<void>) {
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  async function agir(action: () => Promise<string | void>): Promise<boolean> {
    setOccupe(true)
    setErreur(null)
    setInfo(null)
    try {
      const texte = await action()
      await recharger()
      if (texte) setInfo(texte)
      return true
    } catch (e) {
      setErreur(messageErreur(e))
      return false
    } finally {
      setOccupe(false)
    }
  }
  return { occupe, erreur, info, agir }
}
