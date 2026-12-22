// Fonction Supabase Edge (Deno) : contacts suivi et formateur d'une séance, depuis la console.
//   POST { action: 'chercher', saisie }
//   POST { action: 'ajouter', organisme, seances, contact }   contact = { id } (déjà connu de l'application),
//        { notion_id } (trouvé par la recherche) ou { prenom, nom, email } (nouvelle fiche)
//   POST { action: 'retirer', organisme, seances, contact: { id } }
//   POST { action: 'formateur', seance, formateur }           formateur = id connu de l'application, ou null (aucun)
// Réservée à l'administration : déployée sans vérification JWT (verify_jwt = false), le jeton est
// contrôlé ici, et la base choisit elle-même les commandes concernées (suivi_admin_contact_cibles, suivi_admin_formateur_cible).
// N'écrit que dans Notion ; la console lance ensuite la synchronisation habituelle.
// Voir docs/SPEC-SUIVI-CLIENT.md.

import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  changerFormateur,
  changerSeances,
  chercher,
  creerFiche,
  ErreurClaire,
  lireFiche,
  sourceContacts,
  verifierPersonne,
  type AppelNotion,
  type Fiche,
  type Seance,
} from './logique.ts'

const NOTION = 'https://api.notion.com/v1'
const VERSION_NOTION = '2025-09-03'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function repondre(statut: number, corps: unknown): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json' } })
}
const erreur = (statut: number, message: string, plus: Record<string, unknown> = {}) =>
  repondre(statut, { erreur: message, error: message, ...plus })

function connecterNotion(jeton: string): AppelNotion {
  return async (chemin, init = {}) => {
    // Une création n'est jamais rejouée après une panne : elle pourrait avoir réussi (doublon).
    const creation = init.method === 'POST' && chemin === '/pages'
    for (let essai = 0; essai < 3; essai++) {
      const r = await fetch(NOTION + chemin, {
        ...init,
        headers: { Authorization: `Bearer ${jeton}`, 'Notion-Version': VERSION_NOTION, 'Content-Type': 'application/json' },
      })
      if (r.ok) return await r.json()
      const corps = await r.text()
      if (r.status === 429 || (r.status >= 500 && !creation)) {
        const attente = Math.min(Number(r.headers.get('Retry-After')) || 1 + essai, 10)
        await new Promise((ok) => setTimeout(ok, attente * 1000))
        continue
      }
      console.error('suivi-contacts notion', r.status, corps.slice(0, 300))
      if (r.status === 403) {
        throw new ErreurClaire('L’application n’a pas le droit d’écrire dans Notion. Dans Notion, ouvre la connexion « REVOLia Live suivi » et autorise l’ajout et la modification de contenu.', 403)
      }
      if (r.status === 404) throw new ErreurClaire('Notion ne trouve pas cette page, ou ne la partage pas avec l’application.', 404)
      if (creation && r.status >= 500) {
        throw new ErreurClaire('Notion n’a pas confirmé la création de la fiche. Cherche cette personne avant de recommencer.', 502)
      }
      throw new ErreurClaire('Notion a refusé la demande. Réessaie dans un instant.', 502)
    }
    throw new ErreurClaire('Notion ne répond pas pour le moment. Réessaie dans un instant.', 502)
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return erreur(405, "Cette fonction s'utilise uniquement depuis l'application.")

  // Toujours le jeton de la personne connectée : ici, aucune clé de service.
  const autorisation = req.headers.get('Authorization')
  if (!autorisation) return erreur(401, 'Connecte-toi pour gérer les contacts.')
  const client = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: autorisation } },
    auth: { persistSession: false },
  })
  const { data: estAdmin, error: refus } = await client.rpc('est_admin')
  if (refus || estAdmin !== true) return erreur(403, "Les contacts sont réservés à l'administration.")

  const jeton = Deno.env.get('NOTION_TOKEN') ?? ''
  const commandes = Deno.env.get('NOTION_SOURCE_COMMANDES') ?? ''
  if (!jeton || !commandes) return erreur(503, "La connexion à Notion n'est pas encore réglée.")

  const corps = await req.json().catch(() => null)
  const notion = connecterNotion(jeton)
  let creee: Fiche | null = null
  try {
    if (corps?.action === 'chercher') {
      const source = await sourceContacts(notion, commandes)
      return repondre(200, { fiches: await chercher(notion, source, String(corps.saisie ?? '')) })
    }
    // Les refus écrits dans la base sont en français ; le reste est technique.
    const refusBase = (e: { code: string; message: string }) =>
      erreur(400, ['22023', 'P0002', '42501'].includes(e.code) ? e.message : 'Cette demande est incomplète. Recharge la page et recommence.')

    if (corps?.action === 'formateur') {
      const { data, error } = await client.rpc('suivi_admin_formateur_cible', { p_seance: corps.seance, p_formateur: corps.formateur ?? null })
      if (error) return refusBase(error)
      const cible = data as { seance: string; formateur: string | null }
      await changerFormateur(notion, cible.seance, cible.formateur)
      return repondre(200, { ok: true })
    }
    if (corps?.action !== 'ajouter' && corps?.action !== 'retirer') return erreur(400, 'Demande inconnue.')

    const ajouter = corps.action === 'ajouter'
    const contact = corps.contact ?? {}
    const { data, error } = await client.rpc('suivi_admin_contact_cibles', {
      p_organisme: corps.organisme,
      p_seances: corps.seances,
      p_contact: contact.id ?? null,
      p_ajouter: ajouter,
    })
    if (error) return refusBase(error)
    const cibles = data as { seances: Seance[]; contact: Fiche | null }

    let fiche = cibles.contact
    if (!fiche) {
      if (!ajouter) return erreur(400, 'Personne introuvable. Recharge la page.')
      if (contact.notion_id) {
        fiche = await lireFiche(notion, await sourceContacts(notion, commandes), String(contact.notion_id))
      } else {
        const personne = verifierPersonne(contact)
        fiche = creee = await creerFiche(notion, await sourceContacts(notion, commandes), personne)
      }
    }
    const bilan = await changerSeances(notion, cibles.seances, fiche.notion_id, ajouter)
    return repondre(200, { fiche, creee: Boolean(creee), ...bilan })
  } catch (e) {
    if (e instanceof ErreurClaire) return erreur(e.statut, e.message, e.existante ? { existante: e.existante } : {})
    console.error('suivi-contacts', e instanceof Error ? e.message : String(e))
    return erreur(502, 'La connexion avec Notion a échoué. Réessaie dans un instant.')
  }
})
