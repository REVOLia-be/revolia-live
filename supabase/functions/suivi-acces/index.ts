// Fonction Supabase Edge (Deno) : les deux emails qui prouvent une adresse, depuis suivi.revolia.be (sans connexion).
//   POST { email }                                    → lien de connexion (15 minutes), voir suivi_demander_lien
//   POST { inscription: { jeton, prenom, nom, email } } → confirmation d'inscription (24 heures), voir suivi_demander_inscription
// Chaque lien sert une seule fois. La réponse au navigateur est TOUJOURS la même, que l'adresse soit connue ou non,
// et elle part avant l'envoi : ni le texte ni le temps de réponse ne permettent de deviner qui est client ou inscrit.
// Déployée sans vérification JWT (verify_jwt = false) : la page n'a pas de session ; les limites sont tenues par la base.
// Voir docs/SPEC-SUIVI-CLIENT.md et docs/SPEC-PARTICIPANTS.md.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { construireEmail, construireInscription } from './gabarit.ts'

const SITE = (Deno.env.get('SUIVI_SITE_URL') || 'https://suivi.revolia.be').replace(/\/$/, '')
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

// Continue après la réponse au navigateur.
declare const EdgeRuntime: { waitUntil(tache: Promise<unknown>): void }

async function envoyer(a: string, email: { sujet: string; html: string; text: string }): Promise<void> {
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: Deno.env.get('SUIVI_EXPEDITEUR'), to: [a], subject: email.sujet, html: email.html, text: email.text }),
    })
    if (!r.ok) console.error("Resend a refusé l'envoi :", r.status, (await r.text()).slice(0, 200))
  } catch (e) {
    console.error('Resend injoignable :', e instanceof Error ? e.message : String(e))
  }
}

// Le jeton est dans le fragment (#) : il n'apparaît ni dans les journaux du serveur ni dans un en-tête Referer.
const adresse = (page: string, jeton: string) => `${SITE}/${page}#${encodeURIComponent(jeton)}`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return repondre(405, { erreur: 'Demande non reconnue.' })
  if (!Deno.env.get('RESEND_API_KEY') || !Deno.env.get('SUIVI_EXPEDITEUR')) {
    console.error('suivi-acces : secrets RESEND_API_KEY ou SUIVI_EXPEDITEUR absents')
    return repondre(503, { erreur: "L'envoi d'emails n'est pas encore disponible. Réessayez plus tard." })
  }

  let corps: Record<string, unknown> | null
  try {
    corps = await req.json()
  } catch {
    return repondre(400, { erreur: 'La demande est illisible. Rechargez la page et réessayez.' })
  }
  const serveur = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })

  if (corps?.inscription && typeof corps.inscription === 'object') {
    const i = corps.inscription as Record<string, unknown>
    const texte = (v: unknown) => (typeof v === 'string' ? v.slice(0, 300) : '')
    const { data, error } = await serveur.rpc('suivi_demander_inscription', {
      p_jeton: texte(i.jeton), p_prenom: texte(i.prenom), p_nom: texte(i.nom), p_email: texte(i.email),
    })
    if (error) {
      // Refus écrits pour la personne (22023 : saisie ou formation close ; P0002 : lien arrêté). Aucun ne dépend de l'adresse.
      if (error.code === '22023' || error.code === 'P0002') return repondre(400, { erreur: error.message })
      console.error('suivi_demander_inscription a échoué :', error.message)
      return repondre(500, { erreur: "La demande n'a pas pu être enregistrée. Réessayez dans un instant." })
    }
    if (data?.jeton) {
      const d = data as { jeton: string; email: string; titre: string; organisme: string }
      EdgeRuntime.waitUntil(envoyer(d.email, construireInscription({ titre: d.titre, organisme: d.organisme, lien: adresse('inscription/confirmer', d.jeton) })))
    }
    return repondre(200, { ok: true })
  }

  const email = corps?.email
  if (typeof email === 'string' && email.length <= 254) {
    EdgeRuntime.waitUntil((async () => {
      const { data, error } = await serveur.rpc('suivi_demander_lien', { p_email: email })
      if (error) console.error('suivi_demander_lien a échoué :', error.message)
      if (error || !data?.jeton) return
      const d = data as { jeton: string; email: string; nom?: string | null }
      await envoyer(d.email, construireEmail({ nom: d.nom, lien: adresse('connexion', d.jeton), minutes: MINUTES }))
    })())
  }
  return repondre(200, NEUTRE)
})
