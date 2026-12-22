// Tests des contacts suivi écrits dans Notion (supabase/functions/suivi-contacts/logique.ts).
// Lancer : node --experimental-strip-types scripts/test-suivi-contacts.mjs
import assert from 'node:assert/strict'
import { changerFormateur, changerSeances, chercher, creerFiche, lireFiche, sourceContacts, verifierPersonne } from '../supabase/functions/suivi-contacts/logique.ts'
import { COMMANDES, CONTACTS, fauxNotion } from './faux-notion.mjs'

const n = fauxNotion()
const camille = n.contact({ prenom: 'Camille', nom: 'Dupont', email: 'Camille.Dupont@exemple.be' })
const sam = n.contact({ prenom: 'Sam', nom: 'Leroy', email: 'sam@exemple.be' })
const sansEmail = n.contact({ titre: 'Nom: Alex Martin' })

// La base Contacts se déduit du champ « Contact suivi ».
const source = await sourceContacts(n.appel, COMMANDES)
assert.equal(source, CONTACTS)
await assert.rejects(sourceContacts(async () => ({ properties: {} }), COMMANDES), /introuvable/)

// Recherche : chaque mot compte, dans n'importe quel ordre, nom ou email.
assert.deepEqual((await chercher(n.appel, source, 'dupont camille')).map((f) => f.notion_id), [camille])
assert.deepEqual((await chercher(n.appel, source, 'sam@ex')).map((f) => f.notion_id), [sam])
assert.equal((await chercher(n.appel, source, 'camille leroy')).length, 0)
assert.deepEqual(await chercher(n.appel, source, 'alex'), [{ notion_id: sansEmail, nom: 'Alex Martin', email: null }])
await assert.rejects(chercher(n.appel, source, ' a '), /2 lettres/)

// Saisie d'une nouvelle personne.
assert.deepEqual(verifierPersonne({ prenom: ' Lou ', nom: 'Van  Test', email: ' Lou@Exemple.be ' }), { prenom: 'Lou', nom: 'Van Test', email: 'lou@exemple.be' })
for (const p of [null, { prenom: 'Lou', nom: '', email: 'a@b.be' }, { prenom: 'Lou', nom: 'Test', email: 'pas une adresse' }, { prenom: 'Lou', nom: 'Test', email: 'a@b.be,c@d.be' }]) {
  assert.throws(() => verifierPersonne(p))
}

// Doublon : même adresse, casse différente → la fiche existante est proposée, rien n'est écrit.
await assert.rejects(creerFiche(n.appel, source, { prenom: 'C', nom: 'D', email: 'camille.dupont@exemple.be' }), (e) => e.statut === 409 && e.existante.notion_id === camille)
assert.equal(n.ecritures.length, 0)
// Une adresse qui en contient une autre n'est pas un doublon.
const lou = await creerFiche(n.appel, source, { prenom: 'Lou', nom: 'Van Test', email: 'am@exemple.be' })
assert.equal(lou.nom, 'Lou Van Test')
assert.equal((await lireFiche(n.appel, source, lou.notion_id)).email, 'am@exemple.be')

// Fiche choisie : refusée sans email, hors de « Contacts » ou avec un identifiant fantaisiste.
await assert.rejects(lireFiche(n.appel, source, sansEmail), /pas d’email/)
await assert.rejects(lireFiche(n.appel, source, n.commande()), /plus dans la base/)
await assert.rejects(lireFiche(n.appel, source, '../users'), /introuvable/)

// Relier : les contacts déjà présents restent ; recommencer ne change rien.
const a = n.commande([camille])
const b = n.commande()
const seances = [{ notion_id: a, titre: 'Jour 1' }, { notion_id: b, titre: 'Jour 2' }]
assert.deepEqual(await changerSeances(n.appel, seances, sam, true), { reussies: ['Jour 1', 'Jour 2'], echecs: [] })
assert.deepEqual(n.contactsDe(a), [camille, sam])
assert.deepEqual(n.contactsDe(b), [sam])
const avant = n.ecritures.length
await changerSeances(n.appel, seances, sam.replace(/-/g, ''), true)
assert.equal(n.ecritures.length, avant)

// Retirer : seulement cette personne, seulement cette séance ; la fiche existe toujours.
await changerSeances(n.appel, [seances[0]], camille, false)
assert.deepEqual(n.contactsDe(a), [sam])
assert.ok(n.pages.has(camille))

// Panne sur une séance : l'autre est faite et le bilan le dit.
n.enPanne.add(a)
assert.deepEqual(await changerSeances(n.appel, seances, camille, true), { reussies: ['Jour 2'], echecs: [{ titre: 'Jour 1', raison: 'Notion n’a pas répondu' }] })
// Liste incomplète renvoyée par Notion : on n'écrit pas (des contacts seraient effacés).
n.pages.get(b).properties['Contact suivi'].has_more = true
assert.equal((await changerSeances(n.appel, [seances[1]], lou.notion_id, true)).echecs.length, 1)
assert.deepEqual(n.contactsDe(b), [sam, camille])

// Formateur : un seul remplacé, rien d'autre touché, une équipe jamais écrasée.
const rel = (...ids) => ({ type: 'relation', relation: ids.map((id) => ({ id })), has_more: false })
const formateursDe = (id) => n.pages.get(id).properties.Formateurs.relation.map((r) => r.id)
const F1 = '33333333-3333-4333-8333-333333333333'
const F2 = '44444444-4444-4444-8444-444444444444'
const c = n.commande([sam], { Formateurs: rel(F1) })
await changerFormateur(n.appel, c, F2)
assert.deepEqual(formateursDe(c), [F2])
assert.deepEqual(n.contactsDe(c), [sam])
const nb = n.ecritures.length
await changerFormateur(n.appel, c, F2.replace(/-/g, ''))
assert.equal(n.ecritures.length, nb, 'déjà ce formateur : aucune écriture')
await changerFormateur(n.appel, c, null)
assert.deepEqual(formateursDe(c), [])
const equipe = n.commande([], { Formateurs: rel(F1, F2) })
await assert.rejects(changerFormateur(n.appel, equipe, F1), /plusieurs formateurs/)
assert.deepEqual(formateursDe(equipe), [F1, F2])
await assert.rejects(changerFormateur(n.appel, n.commande(), F1), /ajoute la connexion/)

console.log('✅ Contacts suivi : tous les tests sont passés.')
