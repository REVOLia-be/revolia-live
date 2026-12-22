// Petit Notion en mémoire pour les tests : même forme que l'API (version 2025-09-03), données fictives.
// Il refuse toute écriture autre que « nouvelle fiche Contacts », « champ Contact suivi » et « champ Formateurs ».
import { randomUUID } from 'node:crypto'

export const COMMANDES = '11111111-1111-4111-8111-111111111111'
export const CONTACTS = '22222222-2222-4222-8222-222222222222'
const riche = (t) => (t ? [{ type: 'text', plain_text: t }] : [])

export function fauxNotion() {
  const pages = new Map()
  const ecritures = []
  const enPanne = new Set()

  function contact({ prenom = '', nom = '', titre = `${prenom} ${nom}`.trim(), email = null, source = CONTACTS }) {
    const id = randomUUID()
    pages.set(id, {
      id,
      parent: { type: 'data_source_id', data_source_id: source },
      properties: {
        'Nom - prénom': { type: 'title', title: riche(titre) },
        Prénom: { type: 'rich_text', rich_text: riche(prenom) },
        Nom: { type: 'rich_text', rich_text: riche(nom) },
        'E-mail': { type: 'email', email },
      },
    })
    return id
  }
  function commande(contacts = [], proprietes = {}) {
    const id = randomUUID()
    pages.set(id, {
      id,
      parent: { type: 'data_source_id', data_source_id: COMMANDES },
      properties: { 'Contact suivi': { type: 'relation', relation: contacts.map((x) => ({ id: x })), has_more: false }, ...proprietes },
    })
    return id
  }

  const texteDe = (page, champ) => {
    const p = page.properties[champ]
    return p.type === 'email' ? (p.email ?? '') : (p.title ?? p.rich_text).map((m) => m.plain_text).join('')
  }
  function correspond(page, f) {
    if (f.and) return f.and.every((x) => correspond(page, x))
    if (f.or) return f.or.some((x) => correspond(page, x))
    const contient = (f.title ?? f.rich_text ?? f.email).contains
    return texteDe(page, f.property).toLowerCase().includes(contient.toLowerCase())
  }

  async function appel(chemin, init = {}) {
    const methode = init.method ?? 'GET'
    const corps = init.body ? JSON.parse(init.body) : null
    if (chemin === `/data_sources/${COMMANDES}`) return { properties: { 'Contact suivi': { type: 'relation', relation: { data_source_id: CONTACTS } } } }
    if (chemin === `/data_sources/${CONTACTS}/query`) {
      const results = [...pages.values()].filter((p) => p.parent.data_source_id === CONTACTS && correspond(p, corps.filter))
      return { results: results.slice(0, corps.page_size), has_more: false }
    }
    if (chemin === '/pages' && methode === 'POST') {
      if (corps.parent.data_source_id !== CONTACTS) throw new Error('écriture interdite : autre base')
      const p = corps.properties
      const t = (x) => x.map((m) => m.text.content).join('')
      const id = contact({ titre: t(p['Nom - prénom'].title), prenom: t(p['Prénom'].rich_text), nom: t(p.Nom.rich_text), email: p['E-mail'].email })
      ecritures.push({ type: 'fiche', id })
      return structuredClone(pages.get(id))
    }
    const id = chemin.replace('/pages/', '')
    const page = pages.get(id)
    if (!page || enPanne.has(id)) throw new Error('indisponible')
    if (methode === 'PATCH') {
      const champs = Object.keys(corps.properties)
      if (Object.keys(corps).join() !== 'properties' || !['Contact suivi', 'Formateurs'].includes(champs.join()) || page.parent.data_source_id !== COMMANDES) {
        throw new Error('écriture interdite : autre champ')
      }
      const [champ] = champs
      page.properties[champ].relation = corps.properties[champ].relation
      ecritures.push({ type: champ === 'Formateurs' ? 'formateur' : 'relation', id })
    }
    return structuredClone(page)
  }
  const contactsDe = (id) => pages.get(id).properties['Contact suivi'].relation.map((r) => r.id)
  return { appel, contact, commande, pages, ecritures, enPanne, contactsDe }
}
