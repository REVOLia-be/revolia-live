// Contacts suivi dans Notion : chercher une fiche, la créer, la relier à une commande, l'en retirer.
// Sans accès réseau direct (l'appel à Notion est fourni) : testé par scripts/test-suivi-contacts.mjs.
//
// Seules écritures possibles :
//   - une NOUVELLE fiche « Contacts » (une fiche existante n'est jamais modifiée ni supprimée) ;
//   - le champ « Contact suivi » d'une commande ;
//   - le champ « Formateurs » d'une commande.

export type AppelNotion = (chemin: string, init?: { method?: string; body?: string }) => Promise<unknown>

export const CHAMP_CONTACT = 'Contact suivi'
export const CHAMP_FORMATEURS = 'Formateurs'
export const CHAMPS_FICHE = { titre: 'Nom - prénom', prenom: 'Prénom', nom: 'Nom', email: 'E-mail', type: 'Type de contact' } as const

export interface Fiche {
  notion_id: string
  nom: string
  email: string | null
}
export interface NouvellePersonne {
  prenom: string
  nom: string
  email: string
}
export interface Seance {
  notion_id: string
  titre: string
}
export interface Bilan {
  reussies: string[]
  echecs: { titre: string; raison: string }[]
}

// Erreur dont le message est écrit pour l'administration (peut être affiché tel quel).
export class ErreurClaire extends Error {
  statut: number
  existante: Fiche | null
  constructor(message: string, statut = 400, existante: Fiche | null = null) {
    super(message)
    this.statut = statut
    this.existante = existante
  }
}

// deno-lint-ignore no-explicit-any
type Page = any
interface Liste {
  results: Page[]
  has_more?: boolean
}

const memeId = (a: string, b: string) => a.replace(/-/g, '').toLowerCase() === b.replace(/-/g, '').toLowerCase()
const ID_NOTION = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/

const texteRiche = (m: { plain_text?: string }[] | undefined) => (m ?? []).map((x) => x.plain_text ?? '').join('').trim()

export function ficheDepuisPage(page: Page): Fiche {
  const p = page.properties ?? {}
  const prenom = texteRiche(p[CHAMPS_FICHE.prenom]?.rich_text)
  const nom = texteRiche(p[CHAMPS_FICHE.nom]?.rich_text)
  const titre = texteRiche(p[CHAMPS_FICHE.titre]?.title).replace(/^nom\s*:\s*/i, '')
  return {
    notion_id: page.id,
    nom: prenom ? `${prenom} ${nom}`.trim() : nom || titre,
    email: p[CHAMPS_FICHE.email]?.email?.trim() || null,
  }
}

export function verifierPersonne(p: Partial<NouvellePersonne> | null | undefined): NouvellePersonne {
  const propre = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')
  const prenom = propre(p?.prenom)
  const nom = propre(p?.nom)
  const email = propre(p?.email).toLowerCase()
  if (!prenom || !nom) throw new ErreurClaire('Indique le prénom et le nom.')
  if (prenom.length > 80 || nom.length > 80) throw new ErreurClaire('Le prénom ou le nom est trop long (80 caractères maximum).')
  if (email.length > 254 || !EMAIL.test(email)) throw new ErreurClaire('Cette adresse email n’est pas valide. Vérifie-la.')
  return { prenom, nom, email }
}

// La base « Contacts » est celle que vise le champ « Contact suivi » : aucun réglage en plus.
export async function sourceContacts(appel: AppelNotion, sourceCommandes: string): Promise<string> {
  const s = (await appel(`/data_sources/${sourceCommandes}`)) as Page
  const id = s?.properties?.[CHAMP_CONTACT]?.relation?.data_source_id
  if (!id) throw new ErreurClaire(`Le champ « ${CHAMP_CONTACT} » est introuvable dans la base « Commandes » de Notion.`, 502)
  return id
}

async function interroger(appel: AppelNotion, source: string, filter: unknown, taille: number): Promise<Page[]> {
  const r = (await appel(`/data_sources/${source}/query`, {
    method: 'POST',
    body: JSON.stringify({ filter, page_size: taille }),
  })) as Liste
  return r.results.filter((p) => !p.in_trash && !p.archived)
}

// Chaque mot tapé doit se trouver quelque part dans la fiche (titre, prénom, nom ou email).
export async function chercher(appel: AppelNotion, source: string, saisie: string): Promise<Fiche[]> {
  const mots = saisie.trim().split(/\s+/).filter(Boolean).slice(0, 5).map((m) => m.slice(0, 100))
  if (mots.join('').length < 2) throw new ErreurClaire('Tape au moins 2 lettres.')
  const filtre = {
    and: mots.map((mot) => ({
      or: [
        { property: CHAMPS_FICHE.titre, title: { contains: mot } },
        { property: CHAMPS_FICHE.prenom, rich_text: { contains: mot } },
        { property: CHAMPS_FICHE.nom, rich_text: { contains: mot } },
        { property: CHAMPS_FICHE.email, email: { contains: mot } },
      ],
    })),
  }
  return (await interroger(appel, source, filtre, 10)).map(ficheDepuisPage)
}

export async function ficheParEmail(appel: AppelNotion, source: string, email: string): Promise<Fiche | null> {
  const pages = await interroger(appel, source, { property: CHAMPS_FICHE.email, email: { contains: email } }, 20)
  return pages.map(ficheDepuisPage).find((f) => f.email?.toLowerCase() === email.toLowerCase()) ?? null
}

export async function creerFiche(appel: AppelNotion, source: string, personne: NouvellePersonne): Promise<Fiche> {
  const existante = await ficheParEmail(appel, source, personne.email)
  if (existante) {
    throw new ErreurClaire(`Cette adresse existe déjà dans Notion : ${existante.nom || 'fiche sans nom'}. Utilise cette fiche.`, 409, existante)
  }
  const texte = (t: string) => [{ type: 'text', text: { content: t } }]
  const page = (await appel('/pages', {
    method: 'POST',
    body: JSON.stringify({
      parent: { type: 'data_source_id', data_source_id: source },
      properties: {
        [CHAMPS_FICHE.titre]: { title: texte(`${personne.prenom} ${personne.nom}`) },
        [CHAMPS_FICHE.prenom]: { rich_text: texte(personne.prenom) },
        [CHAMPS_FICHE.nom]: { rich_text: texte(personne.nom) },
        [CHAMPS_FICHE.email]: { email: personne.email },
        [CHAMPS_FICHE.type]: { multi_select: [{ name: 'Client' }] },
      },
    }),
  })) as Page
  return { notion_id: page.id, nom: `${personne.prenom} ${personne.nom}`, email: personne.email }
}

// Fiche choisie dans la recherche : on vérifie qu'elle vient bien de « Contacts » et qu'elle a un email.
export async function lireFiche(appel: AppelNotion, source: string, id: string): Promise<Fiche> {
  if (!ID_NOTION.test(id)) throw new ErreurClaire('Cette fiche est introuvable dans Notion.', 404)
  const page = (await appel(`/pages/${id}`)) as Page
  if (page.in_trash || page.archived || !memeId(page.parent?.data_source_id ?? '', source)) {
    throw new ErreurClaire('Cette fiche n’est plus dans la base « Contacts » de Notion. Relance la recherche.', 404)
  }
  const fiche = ficheDepuisPage(page)
  if (!fiche.email) throw new ErreurClaire('Cette fiche n’a pas d’email. Ajoute-le dans Notion, puis recommence.')
  return fiche
}

// Ajoute ou retire UNE personne du champ « Contact suivi » de chaque séance, sans toucher aux autres.
// Une séance qui échoue n'empêche pas les suivantes : le bilan dit ce qui a été fait.
export async function changerSeances(appel: AppelNotion, seances: Seance[], contact: string, ajouter: boolean): Promise<Bilan> {
  const bilan: Bilan = { reussies: [], echecs: [] }
  for (const s of seances) {
    try {
      const page = (await appel(`/pages/${s.notion_id}`)) as Page
      if (page.in_trash || page.archived) throw new ErreurClaire('cette commande a été supprimée dans Notion')
      const champ = page.properties?.[CHAMP_CONTACT]
      // Au-delà de 25 personnes, Notion ne renvoie qu'une partie : écrire en effacerait.
      if (champ?.type !== 'relation' || champ.has_more) throw new ErreurClaire(`le champ « ${CHAMP_CONTACT} » n’a pas pu être lu`)
      const actuels: string[] = champ.relation.map((r: { id: string }) => r.id)
      const present = actuels.some((id) => memeId(id, contact))
      if (present !== ajouter) {
        const suite = ajouter ? [...actuels, contact] : actuels.filter((id) => !memeId(id, contact))
        await appel(`/pages/${s.notion_id}`, {
          method: 'PATCH',
          body: JSON.stringify({ properties: { [CHAMP_CONTACT]: { relation: suite.map((id) => ({ id })) } } }),
        })
      }
      bilan.reussies.push(s.titre)
    } catch (e) {
      bilan.echecs.push({ titre: s.titre, raison: e instanceof ErreurClaire ? e.message : 'Notion n’a pas répondu' })
    }
  }
  return bilan
}

// Met UN formateur (ou aucun) sur une commande. Deux formateurs ensemble se gèrent dans Notion :
// on ne remplace jamais une équipe par une seule personne.
export async function changerFormateur(appel: AppelNotion, commande: string, formateur: string | null): Promise<void> {
  const page = (await appel(`/pages/${commande}`)) as Page
  if (page.in_trash || page.archived) throw new ErreurClaire('Cette commande a été supprimée dans Notion.', 404)
  const champ = page.properties?.[CHAMP_FORMATEURS]
  if (champ?.type !== 'relation') {
    throw new ErreurClaire('L’application ne voit pas les formateurs. Dans Notion, ouvre la base « Formateurs » et ajoute la connexion « REVOLia Live suivi ».', 403)
  }
  const actuels: string[] = champ.relation.map((r: { id: string }) => r.id)
  if (actuels.length > 1 || champ.has_more) {
    throw new ErreurClaire('Cette séance a plusieurs formateurs dans Notion. Change-les directement dans Notion.', 409)
  }
  if (formateur ? actuels.length === 1 && memeId(actuels[0], formateur) : actuels.length === 0) return
  await appel(`/pages/${commande}`, {
    method: 'PATCH',
    body: JSON.stringify({ properties: { [CHAMP_FORMATEURS]: { relation: formateur ? [{ id: formateur }] : [] } } }),
  })
}
