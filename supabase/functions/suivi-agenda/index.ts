// Fonction Supabase Edge (Deno) : planning d'un interlocuteur ou d'un formateur, lu par son agenda (abonnement).
//   GET https://suivi.revolia.be/agenda/<jeton>.ics → relais functions/_middleware.js → ici.
// Le relais met le jeton dans l'en-tête x-agenda-jeton : il n'apparaît pas dans les journaux de Supabase.
// Déployée sans vérification JWT (verify_jwt = false) : un agenda ne sait pas se connecter ; le jeton
// secret tient lieu d'accès, vérifié par la base (suivi_agenda_flux). Voir docs/SPEC-SUIVI-CLIENT.md.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { construireFlux, type SeanceFlux } from './flux.ts'

const ENTETES = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' }
const message = (statut: number, texte: string) =>
  new Response(texte, { status: statut, headers: { ...ENTETES, 'Content-Type': 'text/plain; charset=utf-8' } })

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return message(405, 'Demande non reconnue.')
  const jeton = req.headers.get('x-agenda-jeton') ?? ''
  if (!/^[0-9a-f]{64}$/.test(jeton)) return message(404, 'Cette adresse d’agenda n’existe pas.')

  const serveur = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  })
  const { data, error } = await serveur.rpc('suivi_agenda_flux', { p_jeton: jeton })
  if (error) {
    // Panne : une erreur, jamais un planning vide, pour que l'agenda garde ce qu'il a déjà.
    console.error('suivi_agenda_flux a échoué :', error.message)
    return message(503, 'Le planning est momentanément indisponible.')
  }
  if (!data) return message(404, 'Cette adresse d’agenda n’existe plus.')
  const seances = data as SeanceFlux[]
  // Page à consulter en cas de doute : « Mon planning » pour un formateur, la page de suivi pour un organisme.
  const site = seances[0]?.formateur
    ? 'https://quiz.revolia.be/formateur/planning'
    : (Deno.env.get('SUIVI_SITE_URL') || 'https://suivi.revolia.be').replace(/\/$/, '')
  return new Response(req.method === 'HEAD' ? null : construireFlux(seances, site), {
    headers: { ...ENTETES, 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="formations-revolia.ics"' },
  })
})
