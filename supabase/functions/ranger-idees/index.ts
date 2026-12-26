// Fonction Supabase Edge (Deno) : range par sens les réponses d'une question ouverte (carte des idées).
// Appelée depuis la régie ou la projection. Tout passe par le compte du formateur connecté (jamais de clé service_role) :
// la base vérifie qu'il anime la session, limite le nombre de demandes et ne donne que des textes, sans pseudo.
// Le rangement est enregistré mais PAS projeté : le formateur le relit d'abord.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { CONSIGNE, SCHEMA, demande, verifier, type Reponse } from './idees.ts'

const MODELE = 'claude-sonnet-5-5' // le même que pour proposer des questions
const ATTENTE_MAX_MS = 45_000 // la salle attend : au-delà, on garde l'affichage habituel

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const repondre = (statut: number, corps: unknown) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json' } })
const erreur = (statut: number, message: string) => repondre(statut, { error: message })

const RESTENT = 'Les réponses restent affichées comme d’habitude.'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return erreur(405, "Cette fonction s'utilise uniquement depuis la régie.")
  const autorisation = req.headers.get('Authorization')
  if (!autorisation) return erreur(403, 'Tu dois être connecté en tant que formateur.')

  let question = ''
  try {
    question = String((await req.json())?.question ?? '')
  } catch { /* traité juste en dessous */ }
  if (!/^[0-9a-f-]{36}$/i.test(question)) return erreur(400, 'La demande est illisible. Recharge la page et réessaie.')

  const cle = Deno.env.get('ANTHROPIC_API_KEY')
  if (!cle) return erreur(500, "La clé API Claude n'est pas encore configurée dans Supabase (Edge Functions → Secrets, nom ANTHROPIC_API_KEY).")

  const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: autorisation } },
    auth: { persistSession: false },
  })
  const { data, error } = await supabase.rpc('idees_a_ranger', { p_question: question })
  if (error) {
    // Messages en français écrits par nos fonctions ; tout autre message est technique et n'est pas montré.
    const maison = ['22023', '42501', '53400', '55000', 'P0002'].includes(error.code)
    return erreur(maison ? 409 : 500, maison ? error.message : `Le rangement n'a pas pu démarrer. ${RESTENT}`)
  }
  const { enonce, reponses } = data as { enonce: string; reponses: Reponse[] }

  let reponse: Response
  try {
    reponse = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(ATTENTE_MAX_MS),
      headers: { 'x-api-key': cle, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODELE,
        max_tokens: 12000,
        system: CONSIGNE,
        // Effort faible : un rangement est simple, et la salle attend.
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        messages: [{ role: 'user', content: demande(enonce, reponses) }],
      }),
    })
  } catch {
    return erreur(504, `Claude n'a pas répondu à temps. ${RESTENT} Tu peux réessayer.`)
  }
  if (!reponse.ok) {
    console.error('Erreur API Claude, statut', reponse.status) // jamais la clé ni le contenu
    await reponse.body?.cancel()
    if (reponse.status === 401 || reponse.status === 403) return erreur(500, 'La clé API Claude enregistrée dans Supabase est refusée. Vérifie le secret ANTHROPIC_API_KEY.')
    return erreur(503, `Claude est très demandé en ce moment. ${RESTENT} Réessaie dans une minute.`)
  }

  let groupes = null
  let usage = { input_tokens: 0, output_tokens: 0 }
  try {
    const resultat = await reponse.json()
    usage = { input_tokens: resultat.usage?.input_tokens ?? 0, output_tokens: resultat.usage?.output_tokens ?? 0 }
    if (resultat.stop_reason === 'end_turn') {
      const texte = (resultat.content ?? []).find((b: { type: string }) => b.type === 'text')?.text
      groupes = verifier(JSON.parse(texte ?? ''), reponses)
    }
  } catch { /* réponse coupée ou illisible : même message que ci-dessous */ }
  if (!groupes) return erreur(502, `Claude n'a pas réussi à ranger ces réponses. ${RESTENT} Tu peux réessayer.`)

  const { error: refus } = await supabase.rpc('enregistrer_carte_idees', { p_question: question, p_groupes: groupes })
  if (refus) return erreur(500, `Le rangement n'a pas pu être enregistré. ${RESTENT} Réessaie dans un instant.`)
  return repondre(200, { groupes: groupes.length, usage })
})
