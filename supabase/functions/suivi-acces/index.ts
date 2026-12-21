// Fonction Supabase Edge (Deno) : envoie le lien de connexion au suivi client.
//   POST { email } depuis suivi.revolia.be (aucune connexion requise).
// Si l'adresse est validée (voir suivi_demander_lien), un email part via Resend avec un lien
// valable 15 minutes et utilisable une seule fois. La réponse au navigateur est TOUJOURS la même,
// que l'adresse soit connue ou non : on ne peut pas deviner qui est client.
// Déployée sans vérification JWT (verify_jwt = false) : la page n'a pas de session ;
// les limites (3 demandes par adresse et par heure, 60 en tout) sont tenues par la base.
// Voir docs/SPEC-SUIVI-CLIENT.md.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { construireEmail } from './gabarit.ts'

const SITE_PAR_DEFAUT = 'https://suivi.revolia.be'
const MINUTES = 15

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function repondre(statut: number, corps: unknown): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json' } })
}
const NEUTRE = { ok: true, message: 'Si votre adresse est connue, vous allez recevoir un email avec votre lien.' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return repondre(405, { erreur: 'Demande non reconnue.' })

  const cleResend = Deno.env.get('RESEND_API_KEY')
  const expediteur = Deno.env.get('SUIVI_EXPEDITEUR')
  if (!cleResend || !expediteur) {
    console.error('suivi-acces : secrets RESEND_API_KEY ou SUIVI_EXPEDITEUR absents')
    return repondre(503, { erreur: "L'envoi d'emails n'est pas encore disponible. Réessayez plus tard." })
  }

  let email: unknown
  try {
    email = (await req.json())?.email
  } catch {
    return repondre(400, { erreur: 'La demande est illisible. Rechargez la page et réessayez.' })
  }
  if (typeof email !== 'string' || email.length > 254) return repondre(200, NEUTRE)

  const serveur = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })
  const { data, error } = await serveur.rpc('suivi_demander_lien', { p_email: email })
  if (error) {
    console.error('suivi_demander_lien a échoué :', error.message)
    return repondre(200, NEUTRE)
  }
  if (!data || typeof data !== 'object' || !(data as Record<string, unknown>).jeton) return repondre(200, NEUTRE)
  const d = data as { jeton: string; email: string; nom?: string | null }

  // Le jeton est dans le fragment (#) : il n'apparaît ni dans les journaux du serveur ni dans un en-tête Referer.
  const site = (Deno.env.get('SUIVI_SITE_URL') || SITE_PAR_DEFAUT).replace(/\/$/, '')
  const lien = `${site}/connexion#${encodeURIComponent(d.jeton)}`
  const { sujet, html, text } = construireEmail({ nom: d.nom, lien, minutes: MINUTES })

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cleResend}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: expediteur, to: [d.email], subject: sujet, html, text }),
    })
    if (!r.ok) console.error('Resend a refusé l\'envoi :', r.status, (await r.text()).slice(0, 200))
  } catch (e) {
    console.error('Resend injoignable :', e instanceof Error ? e.message : String(e))
  }
  return repondre(200, NEUTRE)
})
