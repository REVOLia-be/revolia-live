// Conversion des pages Notion « Commandes » en lignes simples pour suivi_importer.
// Sans accès réseau : testé par scripts/test-synchro-notion.mjs.
// Seuls les champs utiles au suivi sortent de Notion (jamais les montants, coûts, factures).

// Noms des propriétés dans la base Notion « Commandes ».
export const PROPRIETES = {
  titre: 'Titre de la formation',
  statut: 'Statut',
  date: 'Date de la formation',
  heureDebut: 'Heure début',
  heureFin: 'Heure fin',
  lieu: 'Lieu',
  // Lien de la réunion en ligne, quel que soit le service (Zoom, Teams, Meet, Circle…).
  lienReunion: 'url Zoom',
  lienCampus: 'url revolia campus',
  modalite: 'Modalité',
  participants: 'Nombre de participants',
  numeroPo: 'Numéro PO',
  organismes: 'Organismes de formation',
  contact: 'Contact suivi',
  sequence: 'Séquence',
  formateurs: 'Formateurs',
  inscriptions: 'Inscriptions gérées par',
  participantsRemplis: 'Participants remplis?',
  // Rappels et confirmations déjà faits à la main (Gmail) : on n'envoie pas de doublon.
  rappelEnvoye: 'Rappel envoyé',
  confirmationEnvoyee: 'Email de confirmation',
} as const

// deno-lint-ignore no-explicit-any
type Propriete = any
export interface PageNotion {
  id: string
  last_edited_time?: string
  in_trash?: boolean
  archived?: boolean
  properties: Record<string, Propriete>
}

export interface LigneSeance {
  notion_id: string
  titre: string
  statut: string
  jour: string | null
  debut: string | null
  fin: string | null
  heure_debut: string | null
  heure_fin: string | null
  lieu: string | null
  // Lien pour les participants inscrits (docs/SPEC-PARTICIPANTS.md). Absent : champs pas trouvés, l'application garde ce qu'elle sait.
  lien_reunion?: string | null
  modalite: 'presentiel' | 'en_ligne' | null
  participants_prevus: number | null
  numero_po: string | null
  inscriptions_par: 'client' | 'revolia' | null
  participants_remplis: boolean
  organismes: string[]
  contact: string | null
  // Tous les « Contact suivi » (chacun reçoit les emails) ; `contact` = le premier.
  contacts: string[]
  sequence: string | null
  // null : champ illisible (base « Formateurs » pas partagée), l'application garde ce qu'elle sait.
  formateurs: string[] | null
  rappel_envoye: boolean
  // Vrai si le champ « Email de confirmation » (lien Gmail) est rempli. Le lien lui-même ne sort pas.
  confirmation_envoyee: boolean
  modifie_le: string | null
}

const texteRiche = (morceaux: { plain_text?: string }[] | undefined) =>
  (morceaux ?? []).map((m) => m.plain_text ?? '').join('').trim()

// Texte d'une propriété, quel que soit son type (titre, texte, choix, statut, nombre, email…).
export function texte(p: Propriete): string {
  if (!p) return ''
  switch (p.type) {
    case 'title':
      return texteRiche(p.title)
    case 'rich_text':
      return texteRiche(p.rich_text)
    case 'select':
      return p.select?.name?.trim() ?? ''
    case 'status':
      return p.status?.name?.trim() ?? ''
    case 'number':
      return p.number == null ? '' : String(p.number)
    case 'email':
      return p.email?.trim() ?? ''
    case 'url':
      return p.url?.trim() ?? ''
    case 'formula':
      return p.formula?.string ?? (p.formula?.number != null ? String(p.formula.number) : '')
    default:
      return ''
  }
}

export function relations(p: Propriete): string[] {
  if (!p || p.type !== 'relation') return []
  return (p.relation ?? []).map((r: { id: string }) => r.id).filter(Boolean)
}

// Titre d'une page quelconque (la propriété de type « title », quel que soit son nom).
export function titrePage(page: PageNotion): string {
  const p = Object.values(page.properties ?? {}).find((x: Propriete) => x?.type === 'title')
  return texte(p)
}

// Nom d'un contact, qui sert à la salutation des emails : les titres des pages « Contacts » sont
// saisis de façons diverses, on préfère donc les champs « Prénom » et « Nom ».
export function nomContact(page: PageNotion): string {
  const pr = page.properties ?? {}
  const prenom = texte(pr['Prénom'])
  // « Nom » peut aussi être le titre de la page : il est alors traité comme tel, plus bas.
  const nom = pr['Nom']?.type === 'rich_text' ? texte(pr['Nom']) : ''
  if (prenom) return `${prenom} ${nom}`.trim()
  return nom || titrePage(page).replace(/^nom\s*:\s*/i, '')
}

// Dans la base « Formateurs », « Nom » est le titre de la page et « Prénom » un champ texte.
export function nomFormateur(page: PageNotion): string {
  return `${texte(page.properties?.['Prénom'])} ${titrePage(page)}`.trim()
}

// Premier email trouvé sur une page « Contacts » ou « Formateurs ».
export function emailPage(page: PageNotion): string | null {
  const p = Object.values(page.properties ?? {}).find((x: Propriete) => x?.type === 'email')
  const e = texte(p)
  return e || null
}

const HEURE = /^(\d{1,2})[:h.](\d{2})$/
export function heure(t: string): string | null {
  const m = HEURE.exec(t.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

export function modalite(t: string): 'presentiel' | 'en_ligne' | null {
  const s = t.toLowerCase()
  if (s.includes('en ligne') || s.includes('online')) return 'en_ligne'
  if (s.includes('présentiel') || s.includes('presentiel')) return 'presentiel'
  return null
}

export function inscriptions(t: string): 'client' | 'revolia' | null {
  const s = t.toLowerCase()
  if (s.includes('client')) return 'client'
  if (s.includes('revolia')) return 'revolia'
  return null
}

// Lien de réunion utilisable par un participant. Refusés : le lien d'animateur de Zoom (il donne la main sur la réunion)
// et les adresses d'images, parfois collées dans ce champ.
export function lienReunion(t: string): string | null {
  const brut = /https:\/\/[^\s<>"]+/i.exec(t)?.[0].replace(/[.,;)\]]+$/, '')
  if (!brut || brut.length > 1000 || !URL.canParse(brut)) return null
  const u = new URL(brut)
  if (u.username || u.password) return null
  if (/(^|\.)zoom\.(us|com)$/i.test(u.hostname) && (/^\/s\//i.test(u.pathname) || u.searchParams.has('zak'))) return null
  if (/\.(png|jpe?g|gif|svg|webp|ico)$/i.test(u.pathname) || /\/logo\/?$/i.test(u.pathname)) return null
  return u.href
}

export function convertirCommande(page: PageNotion): LigneSeance {
  const pr = page.properties ?? {}
  const P = PROPRIETES
  const titre = texte(pr[P.titre]) || titrePage(page)
  const date = pr[P.date]?.type === 'date' ? pr[P.date].date : null
  const debutBrut: string | null = date?.start ?? null
  const avecHeure = Boolean(debutBrut && debutBrut.includes('T'))
  const nombre = pr[P.participants]?.type === 'number' ? pr[P.participants].number : null
  const contact = relations(pr[P.contact])
  const sequence = relations(pr[P.sequence])
  return {
    notion_id: page.id,
    titre,
    statut: texte(pr[P.statut]),
    jour: debutBrut && !avecHeure ? debutBrut.slice(0, 10) : null,
    debut: avecHeure ? debutBrut : null,
    fin: avecHeure ? (date?.end ?? null) : null,
    heure_debut: heure(texte(pr[P.heureDebut])),
    heure_fin: heure(texte(pr[P.heureFin])),
    lieu: texte(pr[P.lieu]) || null,
    lien_reunion:
      pr[P.lienReunion] || pr[P.lienCampus]
        ? (lienReunion(texte(pr[P.lienReunion])) ?? lienReunion(texte(pr[P.lienCampus])) ?? lienReunion(texte(pr[P.lieu])))
        : undefined,
    modalite: modalite(texte(pr[P.modalite])),
    participants_prevus: typeof nombre === 'number' && Number.isFinite(nombre) && nombre >= 0 ? Math.round(nombre) : null,
    numero_po: texte(pr[P.numeroPo]) || null,
    inscriptions_par: inscriptions(texte(pr[P.inscriptions])),
    participants_remplis: pr[P.participantsRemplis]?.type === 'checkbox' ? Boolean(pr[P.participantsRemplis].checkbox) : false,
    organismes: relations(pr[P.organismes]),
    contact: contact[0] ?? null,
    contacts: contact,
    sequence: sequence[0] ?? null,
    formateurs: pr[P.formateurs]?.type === 'relation' ? relations(pr[P.formateurs]) : null,
    rappel_envoye: pr[P.rappelEnvoye]?.type === 'checkbox' ? Boolean(pr[P.rappelEnvoye].checkbox) : false,
    confirmation_envoyee: texte(pr[P.confirmationEnvoyee]) !== '',
    modifie_le: page.last_edited_time ?? null,
  }
}

// Date (AAAA-MM-JJ) à partir de laquelle on relit Notion : 30 jours en arrière,
// pour suivre les séances récentes (réalisée, annulée au dernier moment).
export function debutFenetre(maintenant: Date, jours = 30): string {
  const d = new Date(maintenant.getTime() - jours * 86_400_000)
  return d.toISOString().slice(0, 10)
}
