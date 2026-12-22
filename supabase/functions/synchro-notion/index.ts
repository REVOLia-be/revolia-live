// Fonction Supabase Edge (Deno) : copie la base Notion « Commandes » dans le suivi client.
//   POST (planification toutes les 15 min) : en-tête `x-synchro-secret` = secret SYNCHRO_SECRET.
//   POST depuis la console (bouton « Synchroniser maintenant ») : jeton d'un administrateur.
// Lecture seule dans Notion. Déployée sans vérification JWT (verify_jwt = false) : l'accès est
// contrôlé ici (secret de planification OU administrateur connecté).
// Voir docs/SPEC-SUIVI-CLIENT.md.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { convertirCommande, debutFenetre, emailPage, nomContact, nomFormateur, PROPRIETES, titrePage, type PageNotion } from './notion.ts'

const NOTION = 'https://api.notion.com/v1'
// Version figée : propriétés complètes renvoyées par la requête (comportement stable).
const VERSION_NOTION = '2025-09-03'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-synchro-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function repondre(statut: number, corps: unknown): Response {
  return new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json' } })
}
const erreur = (statut: number, message: string) => repondre(statut, { erreur: message, error: message })

// Comparaison en temps constant du secret de planification.
function memeSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

async function appelNotion(jeton: string, chemin: string, init: RequestInit = {}): Promise<unknown> {
  for (let essai = 0; essai < 4; essai++) {
    const r = await fetch(NOTION + chemin, {
      ...init,
      headers: {
        Authorization: `Bearer ${jeton}`,
        'Notion-Version': VERSION_NOTION,
        'Content-Type': 'application/json',
      },
    })
    if (r.status === 429 || r.status >= 500) {
      // Trop de demandes ou Notion indisponible : on patiente un peu et on réessaie.
      const attente = Number(r.headers.get('Retry-After')) || 1 + essai
      await new Promise((ok) => setTimeout(ok, attente * 1000))
      continue
    }
    if (!r.ok) {
      const corps = await r.text()
      throw new Error(`Notion a refusé la demande (${r.status}) : ${corps.slice(0, 200)}`)
    }
    return await r.json()
  }
  throw new Error('Notion ne répond pas pour le moment. Nouvel essai à la prochaine synchronisation.')
}

async function lireCommandes(jeton: string, source: string, depuis: string): Promise<PageNotion[]> {
  const pages: PageNotion[] = []
  let curseur: string | undefined
  do {
    const r = (await appelNotion(jeton, `/data_sources/${source}/query`, {
      method: 'POST',
      body: JSON.stringify({
        filter: { property: PROPRIETES.date, date: { on_or_after: depuis } },
        sorts: [{ property: PROPRIETES.date, direction: 'ascending' }],
        page_size: 100,
        ...(curseur ? { start_cursor: curseur } : {}),
      }),
    })) as { results: PageNotion[]; has_more: boolean; next_cursor: string | null }
    pages.push(...r.results.filter((p) => !p.in_trash && !p.archived))
    curseur = r.has_more && r.next_cursor ? r.next_cursor : undefined
  } while (curseur)
  return pages
}

// Pages reliées (organismes, contacts, séquences) : une lecture par page, 3 à la fois au plus.
async function lirePages(jeton: string, ids: string[]): Promise<PageNotion[]> {
  const resultat: PageNotion[] = []
  for (let i = 0; i < ids.length; i += 3) {
    const lot = await Promise.all(
      ids.slice(i, i + 3).map((id) => appelNotion(jeton, `/pages/${id}`).catch(() => null) as Promise<PageNotion | null>),
    )
    for (const p of lot) if (p) resultat.push(p)
  }
  return resultat
}

// Toute la base « Formateurs », trouvée à partir du champ de « Commandes » (aucun secret en plus).
// null si elle n'est pas partagée avec l'application : le reste de la synchronisation continue.
async function lireFormateurs(jeton: string, commandes: string): Promise<PageNotion[] | null> {
  try {
    const s = (await appelNotion(jeton, `/data_sources/${commandes}`)) as PageNotion
    const source = s.properties?.[PROPRIETES.formateurs]?.relation?.data_source_id
    if (!source) return null
    const pages: PageNotion[] = []
    let curseur: string | undefined
    do {
      const r = (await appelNotion(jeton, `/data_sources/${source}/query`, {
        method: 'POST',
        body: JSON.stringify({ page_size: 100, ...(curseur ? { start_cursor: curseur } : {}) }),
      })) as { results: PageNotion[]; has_more: boolean; next_cursor: string | null }
      pages.push(...r.results.filter((p) => !p.in_trash && !p.archived))
      curseur = r.has_more && r.next_cursor ? r.next_cursor : undefined
    } while (curseur)
    return pages
  } catch (e) {
    console.error('synchro-notion formateurs', e instanceof Error ? e.message : String(e))
    return null
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return erreur(405, "Cette fonction s'utilise uniquement depuis l'application.")

  const urlProjet = Deno.env.get('SUPABASE_URL') ?? ''

  // --- 1. Qui appelle ? La planification (secret) ou un administrateur connecté. ---
  const secret = Deno.env.get('SYNCHRO_SECRET') ?? ''
  const parPlanification = memeSecret(req.headers.get('x-synchro-secret') ?? '', secret)
  if (!parPlanification) {
    const autorisation = req.headers.get('Authorization')
    if (!autorisation) return erreur(401, 'Connecte-toi pour lancer la synchronisation.')
    const client = createClient(urlProjet, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      global: { headers: { Authorization: autorisation } },
      auth: { persistSession: false },
    })
    const { data: estAdmin, error } = await client.rpc('est_admin')
    if (error || estAdmin !== true) return erreur(403, "La synchronisation est réservée à l'administration.")
  }

  const serveur = createClient(urlProjet, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })
  const jeton = Deno.env.get('NOTION_TOKEN') ?? ''
  const source = Deno.env.get('NOTION_SOURCE_COMMANDES') ?? ''
  if (!jeton || !source) {
    const message = "La connexion à Notion n'est pas encore réglée (secrets NOTION_TOKEN et NOTION_SOURCE_COMMANDES)."
    await serveur.rpc('suivi_noter_echec', { p_message: message })
    return erreur(503, message)
  }

  try {
    // --- 2. Lecture de Notion ---
    const depuis = debutFenetre(new Date())
    const commandes = await lireCommandes(jeton, source, depuis)
    const seances = commandes.map(convertirCommande)

    const unique = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => Boolean(x)))]
    const [organismes, contacts, sequences, formateurs] = await Promise.all([
      lirePages(jeton, unique(seances.flatMap((s) => s.organismes))),
      lirePages(jeton, unique(seances.flatMap((s) => s.contacts))),
      lirePages(jeton, unique(seances.map((s) => s.sequence))),
      lireFormateurs(jeton, source),
    ])

    // --- 3. Import (le serveur compare, tient le journal et masque ce qui a disparu) ---
    const { data, error } = await serveur.rpc('suivi_importer', {
      p_donnees: {
        complet: true,
        depuis,
        organismes: organismes.map((p) => ({ notion_id: p.id, nom: titrePage(p) })),
        contacts: contacts.map((p) => ({ notion_id: p.id, nom: nomContact(p), email: emailPage(p) })),
        sequences: sequences.map((p) => ({ notion_id: p.id, titre: titrePage(p) })),
        formateurs: formateurs?.map((p) => ({ notion_id: p.id, nom: nomFormateur(p), email: emailPage(p) })) ?? null,
        seances,
      },
    })
    if (error) throw new Error(error.message)
    return repondre(200, data)
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('synchro-notion', message)
    await serveur.rpc('suivi_noter_echec', { p_message: message })
    return erreur(502, 'La synchronisation avec Notion a échoué. Détail dans la console : onglet Suivi.')
  }
})
