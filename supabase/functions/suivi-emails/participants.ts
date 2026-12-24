// Envoi des emails aux participants, un par personne, et lecture des retours de Resend.
// Sans dépendance : testé par scripts/test-gabarit-participants.mjs.

import { construireEmailParticipant, type DonneesParticipant, type SeanceParticipant } from './gabarit-participants.ts'

export const estPourParticipants = (type: string) => type.startsWith('participant_')

export interface Groupe extends Omit<DonneesParticipant, 'prenom' | 'seances'> {
  repondre_a: string | null
  seances: SeanceParticipant[]
  destinataires: { id: string; prenom: string; nom: string; email: string; seances: string[]; refait: string | null }[]
  envois: { nom: string; email: string; statut: string; erreur: string | null }[]
}

export interface Resultat {
  id: string
  email: string
  statut: 'envoye' | 'echec' | 'non_distribue'
  resend_id: string | null
  erreur: string | null
}

// Ses propres séances seulement.
const pour = (g: Groupe, prenom: string, seances?: string[]): DonneesParticipant => ({
  type: g.type, organisme: g.organisme, details: g.details, prenom, seances: seances ? g.seances.filter((s) => seances.includes(s.id)) : g.seances,
})

// Console : l'email tel que la première personne le recevra, et la liste de tous les destinataires.
export function apercuGroupe(g: Groupe, site: string) {
  const premier = g.destinataires[0]
  const { sujet, html } = construireEmailParticipant(premier ? pour(g, premier.prenom, premier.seances) : pour(g, ''), site)
  return {
    sujet, html, a: null, repondre_a: g.repondre_a, copie_cachee: null,
    personnes: [
      ...g.envois.filter((e) => e.statut !== 'echec' || !g.destinataires.some((d) => d.email === e.email)),
      ...g.destinataires.map((d) => ({ nom: `${d.prenom} ${d.nom}`, email: d.email, statut: null, erreur: null })),
    ],
  }
}

// Resend accepte 10 envois par seconde pour toute l'application : 5 à la fois, au moins 700 ms par lot.
const LOT = 5
const PAUSE = 700
const attendre = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

export async function envoyerGroupe(
  idEmail: string,
  g: Groupe,
  reglages: { cle: string; expediteur: string; site: string },
  noter: (resultats: Resultat[]) => Promise<void>,
): Promise<void> {
  let arret = null as string | null

  async function envoyer(d: Groupe['destinataires'][number], essai = 1): Promise<Resultat> {
    const resultat = (statut: Resultat['statut'], erreur: string | null = null, resend_id: string | null = null): Resultat => ({ id: d.id, email: d.email, statut, resend_id, erreur })
    const donnees = pour(g, d.prenom, d.seances)
    if (!donnees.seances.length) return resultat('echec', 'Aucune séance à annoncer.')
    const { sujet, html, text } = construireEmailParticipant(donnees, reglages.site)
    const corps: Record<string, unknown> = { from: reglages.expediteur, to: [d.email], subject: sujet, html, text }
    if (g.repondre_a) corps.reply_to = g.repondre_a
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        // Une clé par personne : un nouvel essai après une coupure ne crée pas de doublon chez Resend.
        headers: {
          Authorization: `Bearer ${reglages.cle}`, 'Content-Type': 'application/json',
          'Idempotency-Key': `suivi-${idEmail}-${d.id}${d.refait ? `-${d.refait}` : ''}`,
        },
        body: JSON.stringify(corps),
      })
      const texte = await r.text()
      let reponse: { id?: string; name?: string } = {}
      try {
        reponse = JSON.parse(texte)
      } catch { /* réponse illisible */ }
      if (r.ok) return resultat('envoye', null, reponse.id ?? null)
      console.error('Resend a refusé un envoi :', r.status, reponse.name ?? '')
      // Même clé, contenu différent : un premier email est déjà parti à cette personne.
      if (r.status === 409 && reponse.name === 'invalid_idempotent_request') return resultat('envoye')
      if (r.status === 429) {
        if (!/quota/.test(reponse.name ?? '') && essai < 3) {
          await attendre(1100 * essai)
          return envoyer(d, essai + 1)
        }
        arret = 'La limite d’envoi de Resend est atteinte. Réessaie demain, ou change de formule chez Resend.'
        return resultat('echec', arret)
      }
      // 422 sur l'adresse : elle ne marchera pas plus la prochaine fois.
      if (r.status === 422 && /`?to`? field|email address/i.test(texte)) return resultat('non_distribue', 'Adresse refusée par le service d’envoi.')
      return resultat('echec', `Refus du service d’envoi (${r.status}).`)
    } catch (e) {
      console.error('Resend injoignable :', e instanceof Error ? e.message : String(e))
      return resultat('echec', 'Service d’envoi injoignable.')
    }
  }

  for (let i = 0; i < g.destinataires.length; i += LOT) {
    const lot = g.destinataires.slice(i, i + LOT)
    // Limite atteinte : on n'insiste pas, « Renvoyer » reprendra les personnes manquantes.
    if (arret) {
      await noter(g.destinataires.slice(i).map((d) => ({ id: d.id, email: d.email, statut: 'echec' as const, resend_id: null, erreur: arret })))
      return
    }
    const [resultats] = await Promise.all([Promise.all(lot.map((d) => envoyer(d))), i + LOT < g.destinataires.length ? attendre(PAUSE) : null])
    // Noté lot par lot : une coupure ne fait jamais écrire deux fois à la même personne.
    await noter(resultats)
  }
}

// --- Retours de Resend (webhook) ---
const TOLERANCE = 5 * 60

// Signature Svix : HMAC-SHA256 de « id.horodatage.corps ». Comparaison à temps constant (crypto.subtle.verify).
export async function signatureValable(entetes: Headers, brut: string, secret: string, maintenant = Date.now()): Promise<boolean> {
  const id = entetes.get('svix-id')
  const quand = entetes.get('svix-timestamp')
  const signatures = entetes.get('svix-signature')
  if (!id || !quand || !signatures || !(Math.abs(maintenant / 1000 - Number(quand)) <= TOLERANCE)) return false
  const octets = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  try {
    const cle = await crypto.subtle.importKey('raw', octets(secret.replace(/^whsec_/, '')), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
    const message = new TextEncoder().encode(`${id}.${quand}.${brut}`)
    for (const s of signatures.split(' ')) {
      const [version, valeur] = s.split(',')
      if (version === 'v1' && valeur && (await crypto.subtle.verify('HMAC', cle, octets(valeur), message))) return true
    }
  } catch { /* secret ou signature illisible */ }
  return false
}

// Null : rien à retenir (email livré, ouvert…). `perdue` : l'adresse ne marche pas, on ne lui écrit plus.
export function lireRetour(brut: string): { id: string; perdue: boolean; raison: string } | null {
  let r: { type?: string; data?: { email_id?: string; bounce?: { type?: string } } }
  try {
    r = JSON.parse(brut)
  } catch {
    return null
  }
  const id = r?.data?.email_id
  if (!id) return null
  switch (r.type) {
    case 'email.bounced':
      return r.data?.bounce?.type === 'Permanent'
        ? { id, perdue: true, raison: 'Cette adresse n’existe pas ou refuse les emails.' }
        : { id, perdue: false, raison: 'La boîte mail n’a pas accepté l’email (pleine ou indisponible).' }
    case 'email.suppressed':
      return { id, perdue: true, raison: 'Cette adresse a déjà refusé un email.' }
    case 'email.complained':
      return { id, perdue: true, raison: 'La personne a signalé l’email comme indésirable.' }
    case 'email.failed':
      return { id, perdue: false, raison: 'L’envoi a échoué.' }
    default:
      return null
  }
}
