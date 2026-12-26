// Fonction Supabase Edge (Deno) : emails d'après session (docs/SPEC-APRES-SESSION.md). Déployée avec verify_jwt = false.
// Appelée de trois façons :
//   • par la planification (toutes les 15 minutes, en-tête x-synchro-secret) : envoie ce dont l'heure est venue ;
//   • par le téléphone juste après l'inscription, { jeton } : n'envoie que ce qui est déjà dû pour cette fiche ;
//   • par la messagerie du participant (désabonnement en un clic, RFC 8058) : POST ?arret=<jeton de l'email>.
// La base décide de tout : organisme exclu, formation éteinte, arrêt, nombre d'essais (fonction apres_a_envoyer).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { construireEmail, type EnvoiApres } from './gabarit.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const repondre = (statut: number, corps: unknown) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json' } })

function memeSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

async function envoyer(serveur: SupabaseClient, e: EnvoiApres, cle: string, expediteur: string, site: string, projet: string): Promise<boolean> {
  const { sujet, html, text } = construireEmail(e, site)
  let ok = false
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      // Clé d'idempotence : un nouvel essai après une coupure ne crée pas de doublon.
      headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json', 'Idempotency-Key': `apres-${e.id}` },
      body: JSON.stringify({
        from: expediteur,
        to: [e.email],
        subject: sujet,
        html,
        text,
        ...(e.repondre_a ? { reply_to: e.repondre_a } : {}),
        headers: { 'List-Unsubscribe': `<${projet}/functions/v1/apres-session?arret=${e.jeton}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      }),
    })
    ok = r.ok
    // Jamais l'adresse ni le contenu dans les journaux.
    if (!r.ok) console.error('Resend a refusé un exercice, statut', r.status)
  } catch (x) {
    console.error('Resend injoignable :', x instanceof Error ? x.name : 'inconnu')
  }
  const { error } = await serveur.rpc('apres_noter_envoi', { p_envoi: e.id, p_envoye: ok })
  if (error) console.error('apres_noter_envoi a échoué :', error.message)
  return ok
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return repondre(405, { erreur: "Cette adresse s'utilise uniquement depuis l'application." })
  const projet = Deno.env.get('SUPABASE_URL') ?? ''
  const serveur = createClient(projet, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })

  // --- Désabonnement en un clic, depuis la messagerie ---
  const arret = new URL(req.url).searchParams.get('arret')
  if (arret !== null) {
    if (!UUID.test(arret)) return repondre(400, { erreur: "Ce lien n'est pas reconnu." })
    const { error } = await serveur.rpc('apres_arreter', { p_jeton: arret })
    // Fiche disparue avec sa session : plus rien ne part de toute façon.
    if (error && error.code !== 'P0002') return repondre(502, { erreur: "L'arrêt n'a pas été enregistré. Réessaie dans un instant." })
    return repondre(200, { ok: true })
  }

  // --- Planification, ou téléphone juste après l'inscription ---
  let jeton: string | null = null
  if (!memeSecret(req.headers.get('x-synchro-secret') ?? '', Deno.env.get('SYNCHRO_SECRET') ?? '')) {
    const corps = (await req.json().catch(() => null)) as { jeton?: unknown } | null
    if (typeof corps?.jeton !== 'string' || !UUID.test(corps.jeton)) return repondre(400, { erreur: "Cette demande n'est pas reconnue." })
    jeton = corps.jeton
  }
  const cle = Deno.env.get('RESEND_API_KEY')
  const expediteur = Deno.env.get('RAPPORT_EXPEDITEUR')
  if (!cle || !expediteur) return repondre(503, { erreur: "L'envoi des emails n'est pas encore configuré." })
  const site = (Deno.env.get('SITE_URL') || 'https://quiz.revolia.be').replace(/\/$/, '')

  const { data, error } = await serveur.rpc('apres_a_envoyer', { p_jeton: jeton, p_limite: 40 })
  if (error) {
    console.error('apres_a_envoyer a échoué :', error.message)
    return repondre(502, { erreur: "Les emails n'ont pas pu être préparés." })
  }
  let envoyes = 0
  const envois = (data ?? []) as EnvoiApres[]
  for (const [i, e] of envois.entries()) {
    if (i) await new Promise((suite) => setTimeout(suite, 600)) // Resend : deux envois par seconde au plus
    if (await envoyer(serveur, e, cle, expediteur, site, projet)) envoyes++
  }
  return repondre(200, { ok: envoyes === envois.length, envoyes })
})
