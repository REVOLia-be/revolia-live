// Tests de la conversion Notion → suivi client (supabase/functions/synchro-notion/notion.ts).
// Lancer : node --experimental-strip-types scripts/test-synchro-notion.mjs
import assert from 'node:assert/strict'
import { convertirCommande, debutFenetre, emailPage, heure, inscriptions, lienReunion, modalite, nomContact, nomFormateur, titrePage } from '../supabase/functions/synchro-notion/notion.ts'

const riche = (t) => [{ plain_text: t }]

// Ligne type : date seule + heures en texte, séquence, contact, inscriptions.
const page = {
  id: 'p1',
  last_edited_time: '2027-01-02T10:00:00.000Z',
  properties: {
    Nom: { type: 'title', title: riche('PO-1 - 01/02/2027 - Intro') },
    'Titre de la formation': { type: 'rich_text', rich_text: riche('Introduction à l’IA') },
    Statut: { type: 'select', select: { name: 'Confirmé' } },
    'Date de la formation': { type: 'date', date: { start: '2027-02-01', end: null } },
    'Heure début': { type: 'rich_text', rich_text: riche('9h30') },
    'Heure fin': { type: 'rich_text', rich_text: riche('17:00') },
    Lieu: { type: 'rich_text', rich_text: riche('Rue de l’Exemple 1') },
    Modalité: { type: 'select', select: { name: 'en présentiel' } },
    'Nombre de participants': { type: 'number', number: 12 },
    'Numéro PO': { type: 'rich_text', rich_text: riche('PO-1') },
    'Organismes de formation': { type: 'relation', relation: [{ id: 'org-a' }] },
    'Contact suivi': { type: 'relation', relation: [{ id: 'ct-1' }, { id: 'ct-2' }] },
    'Rappel envoyé': { type: 'checkbox', checkbox: true },
    'Email de confirmation': { type: 'url', url: 'https://mail.exemple/fil-prive' },
    Séquence: { type: 'relation', relation: [{ id: 'sq-1' }] },
    Formateurs: { type: 'relation', relation: [{ id: 'f-1' }] },
    'Inscriptions gérées par': { type: 'select', select: { name: 'Client' } },
    'Participants remplis?': { type: 'checkbox', checkbox: true },
    'url Zoom': { type: 'url', url: 'https://zoom.exemple/j/1' },
    // Jamais copié :
    Montant: { type: 'number', number: 1200 },
  },
}
const l = convertirCommande(page)
assert.equal(l.titre, 'Introduction à l’IA')
assert.equal(l.statut, 'Confirmé')
assert.equal(l.jour, '2027-02-01')
assert.equal(l.debut, null)
assert.equal(l.heure_debut, '09:30')
assert.equal(l.heure_fin, '17:00')
assert.equal(l.modalite, 'presentiel')
assert.equal(l.participants_prevus, 12)
assert.equal(l.inscriptions_par, 'client')
assert.equal(l.participants_remplis, true)
assert.deepEqual(l.organismes, ['org-a'])
assert.equal(l.contact, 'ct-1')
assert.deepEqual(l.contacts, ['ct-1', 'ct-2'])
assert.equal(l.rappel_envoye, true)
assert.equal(l.confirmation_envoyee, true)
assert.ok(!JSON.stringify(l).includes('fil-prive'), 'lien Gmail jamais copié')
assert.equal(l.sequence, 'sq-1')
assert.deepEqual(l.formateurs, ['f-1'])
assert.equal(convertirCommande({ id: 'p0', properties: {} }).formateurs, null, 'base « Formateurs » pas partagée : null, pas une liste vide')
assert.equal(nomFormateur({ id: 'f', properties: { Nom: { type: 'title', title: riche('Exemple') }, Prénom: { type: 'rich_text', rich_text: riche('Dominique') } } }), 'Dominique Exemple')
assert.ok(!JSON.stringify(l).includes('1200'), 'montant jamais copié')
assert.equal(l.lien_reunion, 'https://zoom.exemple/j/1')

// Lien de réunion : le premier utilisable entre « url Zoom », « url revolia campus » et une adresse dans « Lieu ».
const lien = (zoom, campus, lieu) =>
  convertirCommande({ id: 'p', properties: { 'url Zoom': { type: 'url', url: zoom }, 'url revolia campus': { type: 'url', url: campus }, Lieu: { type: 'rich_text', rich_text: riche(lieu ?? '') } } }).lien_reunion
assert.equal(lien(null, 'https://communaute.revolia.be/c/x'), 'https://communaute.revolia.be/c/x')
assert.equal(lien(null, null, 'Teams : https://teams.microsoft.com/l/meetup-join/x.'), 'https://teams.microsoft.com/l/meetup-join/x')
assert.equal(lien(null, null, 'via Zoom'), null, 'champ vide : lien effacé')
assert.equal(convertirCommande({ id: 'p', properties: {} }).lien_reunion, undefined, 'champs absents : rien à changer')
for (const refuse of ['http://zoom.us/j/1', 'https://us02web.zoom.us/s/1?zak=x', 'https://us02web.zoom.us/j/1?zak=x', 'https://exemple.be/logo', 'https://exemple.be/a.png', 'https://zoom.us@exemple.be/', 'javascript:alert(1)', '']) {
  assert.equal(lienReunion(refuse), null, `refusé : ${refuse}`)
}
assert.equal(lienReunion('https://us02web.zoom.us/j/1?pwd=a.b'), 'https://us02web.zoom.us/j/1?pwd=a.b')

// Ligne avec horodatage complet, sans les nouveaux champs (pas encore créés dans Notion).
const l2 = convertirCommande({
  id: 'p2',
  properties: {
    Nom: { type: 'title', title: riche('Atelier') },
    Statut: { type: 'select', select: { name: 'Pre-booking' } },
    'Date de la formation': { type: 'date', date: { start: '2027-02-08T09:00:00.000+01:00', end: '2027-02-08T12:00:00.000+01:00' } },
    Modalité: { type: 'select', select: { name: 'En ligne' } },
    'Nombre de participants': { type: 'number', number: null },
  },
})
assert.equal(l2.titre, 'Atelier', 'repli sur le titre de la page')
assert.equal(l2.debut, '2027-02-08T09:00:00.000+01:00')
assert.equal(l2.fin, '2027-02-08T12:00:00.000+01:00')
assert.equal(l2.jour, null)
assert.equal(l2.modalite, 'en_ligne')
assert.equal(l2.participants_prevus, null)
assert.equal(l2.contact, null)
assert.deepEqual(l2.contacts, [])
assert.equal(l2.rappel_envoye, false)
assert.equal(l2.confirmation_envoyee, false)
assert.equal(l2.sequence, null)
assert.equal(l2.inscriptions_par, null)

// Petites conversions
assert.equal(heure('9:00'), '09:00')
assert.equal(heure('13h30'), '13:30')
assert.equal(heure('25:00'), null)
assert.equal(heure('matin'), null)
assert.equal(modalite('Non communiqué'), null)
assert.equal(inscriptions('REVOLia'), 'revolia')
assert.equal(titrePage({ id: 'x', properties: { 'Nom - prénom': { type: 'title', title: riche('Alex Martin') } } }), 'Alex Martin')
assert.equal(emailPage({ id: 'x', properties: { 'E-mail': { type: 'email', email: 'alex@exemple.be' } } }), 'alex@exemple.be')
assert.equal(emailPage({ id: 'x', properties: {} }), null)
assert.equal(debutFenetre(new Date('2027-03-31T12:00:00Z')), '2027-03-01')

// Nom d'un contact : « Prénom » + « Nom », sinon « Nom », sinon le titre sans « Nom: ».
const contact = (titre, prenom = '', nom = '') =>
  nomContact({
    id: 'c',
    properties: {
      'Nom - prénom': { type: 'title', title: riche(titre) },
      Prénom: { type: 'rich_text', rich_text: riche(prenom) },
      Nom: { type: 'rich_text', rich_text: riche(nom) },
    },
  })
assert.equal(contact('Nom: Martin', 'Claire', 'Martin'), 'Claire Martin')
assert.equal(contact('Martin - Claire', ' Claire ', ''), 'Claire')
assert.equal(contact('Nom: ', '', 'Claire Martin'), 'Claire Martin')
assert.equal(contact('Nom: Martin'), 'Martin')
assert.equal(contact('nom :Martin'), 'Martin')
assert.equal(contact('Claire Martin', '  ', '  '), 'Claire Martin')
assert.equal(contact('Nom: '), '')
assert.equal(nomContact({ id: 'c', properties: { Nom: { type: 'title', title: riche('Nom: Martin') } } }), 'Martin', 'titre nommé « Nom »')
assert.equal(nomContact({ id: 'c', properties: {} }), '')

console.log('✅ Conversion Notion : tous les tests passent.')
