// Fonction Supabase Edge (Deno) : emails du suivi client (jalon 2).
// Appelée de deux façons :
//   • par la planification (pg_cron + pg_net, toutes les 15 minutes, en-tête x-synchro-secret) :
//     prépare les emails (suivi_preparer_emails) puis envoie ceux dont l'heure est venue ;
//   • par la console d'administration (jeton de l'administrateur connecté) :
//       { action: 'preparer' }            → prépare tout de suite (après « Synchroniser maintenant ») ;
//       { action: 'apercu', id }          → renvoie le sujet et le HTML de l'email, sans l'envoyer ;
//       { action: 'envoyer', ids: [...] } → envoie maintenant les emails validés.
// Les emails partent via Resend (secrets RESEND_API_KEY et SUIVI_EXPEDITEUR), avec l'adresse de
// réponse et la copie cachée réglées dans la console (table suivi_reglages, jamais dans le dépôt).
// Les emails aux participants (types participant_…) partent un par un, chacun à sa personne : voir participants.ts.
// Troisième appelant : Resend, qui signale les adresses qui ne marchent pas (en-têtes svix-…, secret RESEND_WEBHOOK_SECRET).
// Déployée sans vérification JWT (verify_jwt = false) : l'appel planifié n'a pas de session.
// Voir docs/SPEC-SUIVI-CLIENT.md.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { construireEmail, type DonneesEmail } from './gabarit.ts'
import { apercuGroupe, envoyerGroupe, estPourParticipants, lireRetour, signatureValable, type Groupe } from './participants.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-synchro-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function repondre(statut: number, corps: unknown): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json' } })
}
const erreur = (statut: number, message: string) => repondre(statut, { erreur: message })

function memeSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

type Donnees = DonneesEmail & {
  id: string
  statut: string
  bloque: string | null
  reglages: { signature: string | null; repondre_a: string | null; copie_cachee: string | null }
}

// Pas de copie quand l'administration est elle-même destinataire (JF est aussi formateur).
const copieCachee = (d: Donnees) =>
  d.reglages.copie_cachee?.toLowerCase() === d.destinataire?.email?.toLowerCase() ? null : d.reglages.copie_cachee

async function lire(serveur: SupabaseClient, id: string): Promise<Donnees | null> {
  const { data, error } = await serveur.rpc('suivi_email_donnees', { p_email: id })
  if (error) throw new Error(error.message)
  return (data as Donnees | null) ?? null
}

// Emails aux participants : tout ce qu'il faut pour écrire à chacun.
async function lireGroupe(serveur: SupabaseClient, d: Donnees): Promise<Groupe> {
  const { data, error } = await serveur.rpc('suivi_email_participants', { p_email: d.id })
  if (error || !data) throw new Error(error?.message ?? 'Envoi introuvable.')
  return { ...(data as Omit<Groupe, 'type' | 'organisme' | 'details'>), type: d.type as unknown as Groupe['type'], organisme: d.organisme, details: d.details }
}

async function envoyerAuxParticipants(serveur: SupabaseClient, d: Donnees, cle: string, expediteur: string, site: string): Promise<string> {
  await envoyerGroupe(d.id, await lireGroupe(serveur, d), { cle, expediteur, site }, async (resultats) => {
    const { error } = await serveur.rpc('suivi_envois_noter', { p_email: d.id, p_resultats: resultats })
    if (error) throw new Error(error.message)
  })
  const { data, error } = await serveur.rpc('suivi_email_participants_fin', { p_email: d.id })
  if (error) throw new Error(error.message)
  return data as string
}

// Resend signale une adresse qui n'existe pas, un email classé indésirable ou un envoi raté.
async function traiterRetour(req: Request, serveur: SupabaseClient): Promise<Response> {
  const secret = Deno.env.get('RESEND_WEBHOOK_SECRET')
  if (!secret) return erreur(503, 'Le secret RESEND_WEBHOOK_SECRET manque.')
  const brut = await req.text()
  if (!(await signatureValable(req.headers, brut, secret))) return erreur(401, 'Signature refusée.')
  const retour = lireRetour(brut)
  if (!retour) return repondre(200, { note: false })
  // Le retour peut arriver avant que l'envoi ne soit noté : un second essai après trois secondes.
  for (const attente of [0, 3000]) {
    if (attente) await new Promise((ok) => setTimeout(ok, attente))
    const { data, error } = await serveur.rpc('suivi_retour_email', { p_resend_id: retour.id, p_adresse_perdue: retour.perdue, p_raison: retour.raison })
    if (error) return erreur(502, 'Retour pas enregistré.')
    if (data === true) return repondre(200, { note: true })
  }
  return repondre(200, { note: false })
}

// Envoie un email réservé (statut « en_cours ») et note le résultat.
async function envoyerUn(serveur: SupabaseClient, id: string, cle: string, expediteur: string, site: string): Promise<string> {
  const d = await lire(serveur, id)
  if (!d) return 'introuvable'
  const noter = (ok: boolean, resendId: string | null, message: string | null, bloque = false) =>
    serveur.rpc('suivi_email_resultat', {
      p_email: id, p_ok: ok, p_resend_id: resendId, p_erreur: message, p_destinataire: d.destinataire?.email ?? null, p_bloque: bloque,
    })
  if (d.bloque) {
    await noter(false, null, d.bloque, true)
    return 'bloque'
  }
  if (estPourParticipants(d.type)) return envoyerAuxParticipants(serveur, d, cle, expediteur, site)
  const { sujet, html, text } = construireEmail({ ...d, site })
  const corps: Record<string, unknown> = { from: expediteur, to: [d.destinataire.email], subject: sujet, html, text }
  if (d.reglages.repondre_a) corps.reply_to = d.reglages.repondre_a
  const copie = copieCachee(d)
  if (copie) corps.bcc = [copie]
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      // Clé d'idempotence : un nouvel essai après une coupure ne crée pas de doublon chez Resend.
      headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json', 'Idempotency-Key': `suivi-${id}` },
      body: JSON.stringify(corps),
    })
    const reponse = await r.text()
    if (!r.ok) {
      console.error('Resend a refusé l\'envoi :', r.status, reponse.slice(0, 200))
      await noter(false, null, `Refus de Resend (${r.status}) : ${reponse.slice(0, 200)}`)
      return 'erreur'
    }
    let resendId: string | null = null
    try {
      resendId = (JSON.parse(reponse) as { id?: string }).id ?? null
    } catch { /* réponse sans identifiant */ }
    await noter(true, resendId, null)
    return 'envoye'
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('Resend injoignable :', message)
    await noter(false, null, `Resend injoignable : ${message}`)
    return 'erreur'
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return erreur(405, "Cette fonction s'utilise uniquement depuis l'application.")

  const urlProjet = Deno.env.get('SUPABASE_URL') ?? ''
  const serveur = createClient(urlProjet, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })
  const site = (Deno.env.get('SUIVI_SITE_URL') || 'https://suivi.revolia.be').replace(/\/$/, '')

  if (req.headers.has('svix-signature')) return traiterRetour(req, serveur)

  // --- Qui appelle ? La planification (secret) ou un administrateur connecté. ---
  const parPlanification = memeSecret(req.headers.get('x-synchro-secret') ?? '', Deno.env.get('SYNCHRO_SECRET') ?? '')
  if (!parPlanification) {
    const autorisation = req.headers.get('Authorization')
    if (!autorisation) return erreur(401, 'Connecte-toi pour gérer les emails.')
    const client = createClient(urlProjet, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      global: { headers: { Authorization: autorisation } },
      auth: { persistSession: false },
    })
    const { data: estAdmin, error } = await client.rpc('est_admin')
    if (error || estAdmin !== true) return erreur(403, "Les emails du suivi sont réservés à l'administration.")
  }

  let corps: { action?: string; id?: string; ids?: string[] } = {}
  try {
    corps = (await req.json()) ?? {}
  } catch { /* corps vide : planification */ }
  const action = parPlanification ? 'planification' : corps.action

  try {
    if (action === 'apercu') {
      if (typeof corps.id !== 'string') return erreur(400, 'Email non précisé.')
      const d = await lire(serveur, corps.id)
      if (!d) return erreur(404, 'Cet email n’existe plus. Recharge la page.')
      if (estPourParticipants(d.type)) return repondre(200, { ...apercuGroupe(await lireGroupe(serveur, d), site), bloque: d.bloque })
      const { sujet, html } = construireEmail({ ...d, site })
      return repondre(200, {
        sujet, html, a: d.destinataire?.email ?? null, repondre_a: d.reglages.repondre_a, copie_cachee: copieCachee(d), bloque: d.bloque,
      })
    }

    if (action === 'preparer' || action === 'planification') {
      const { data, error } = await serveur.rpc('suivi_preparer_emails')
      if (error) throw new Error(error.message)
      if (action === 'preparer') return repondre(200, data)
    }

    if (action !== 'planification' && action !== 'envoyer') return erreur(400, 'Demande non reconnue.')

    const cle = Deno.env.get('RESEND_API_KEY')
    const expediteur = Deno.env.get('SUIVI_EXPEDITEUR')
    if (!cle || !expediteur) {
      return erreur(503, "L'envoi d'emails n'est pas encore réglé (secrets RESEND_API_KEY et SUIVI_EXPEDITEUR).")
    }
    const ids = action === 'envoyer' ? (Array.isArray(corps.ids) ? corps.ids.filter((x) => typeof x === 'string').slice(0, 50) : []) : null
    if (ids && ids.length === 0) return erreur(400, 'Aucun email à envoyer.')
    const { data: pris, error } = await serveur.rpc('suivi_emails_reserver', { p_ids: ids })
    if (error) throw new Error(error.message)
    const bilan: Record<string, number> = { envoye: 0, erreur: 0, bloque: 0 }
    for (const id of (pris as string[]) ?? []) {
      let r = 'erreur'
      try {
        r = await envoyerUn(serveur, id, cle, expediteur, site)
      } catch (e) {
        // Un envoi interrompu n'empêche pas les autres de partir.
        console.error('suivi-emails', id, e instanceof Error ? e.message : String(e))
      }
      bilan[r] = (bilan[r] ?? 0) + 1
    }
    return repondre(200, bilan)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('suivi-emails', message)
    return erreur(502, 'Les emails n’ont pas pu être traités. Réessaie dans quelques minutes.')
  }
})
