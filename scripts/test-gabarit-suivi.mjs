// Tests des emails du suivi client (supabase/functions/suivi-emails/gabarit.ts).
// Lancer : node --experimental-strip-types scripts/test-gabarit-suivi.mjs [dossier-apercus]
import assert from 'node:assert/strict'
import { existsSync, writeFileSync } from 'node:fs'
import { construireEmail, entete, horaire, participantsPrevus, signatureMarque, sujet, tete } from '../supabase/functions/suivi-emails/gabarit.ts'
import { construireEmail as construireAcces, construireInscription, entete as enteteAcces, signatureMarque as signatureAcces, tete as teteAcces } from '../supabase/functions/suivi-acces/gabarit.ts'

const seance = (x = {}) => ({
  titre: 'Parcours IA — jour 1', sequence: 'Parcours IA en 2 jours', debut: '2027-01-14T08:00:00Z', fin: '2027-01-14T11:30:00Z',
  horaire_a_confirmer: false, lieu: 'Rue de l’Exemple 2, 4000 Liège', en_ligne: false, participants_prevus: 12,
  numero_po: 'PO-2027-001', inscriptions_par: 'client', participants_remplis: false, ...x,
})
const base = (type, x = {}) => ({
  type, destinataire: { nom: 'Camille Durand', email: 'camille@exemple.be' }, organisme: 'Organisme Exemple',
  seances: [seance()], reglages: { signature: 'Jean-François Culot — REVOLia' }, ...x,
})

assert.equal(horaire(seance()), 'de 09h00 à 12h30', 'heure belge en hiver')
assert.equal(horaire(seance({ horaire_a_confirmer: true })), 'horaire à confirmer')
assert.equal(participantsPrevus(null), 'Jusqu’à 15 participants')

const cas = {
  confirmation: base('confirmation', { seances: [seance(), seance({ titre: 'Parcours IA — jour 2', debut: '2027-01-21T08:00:00Z', fin: '2027-01-21T11:30:00Z', en_ligne: true, lieu: null })] }),
  rappel_j7: base('rappel_j7'),
  rappel_j2: base('rappel_j2'),
  modification: base('modification', { details: {
    avant: { debut: '2027-01-14T08:00:00Z', fin: '2027-01-14T11:30:00Z', lieu: 'Rue de l’Exemple 2, 4000 Liège', modalite: 'presentiel' },
    apres: { debut: '2027-01-14T12:00:00Z', fin: '2027-01-14T15:30:00Z', lieu: 'Rue de l’Exemple 2, 4000 Liège', modalite: 'presentiel' } },
    seances: [seance({ debut: '2027-01-14T12:00:00Z', fin: '2027-01-14T15:30:00Z' })] }),
  annulation: base('annulation'),
}
const dossier = process.argv[2]
for (const [type, d] of Object.entries(cas)) {
  const e = construireEmail(d)
  assert.ok(e.html.includes('Bonjour Camille,'), `${type} : salutation`)
  assert.ok(e.html.includes('Bien à vous') && /réponde[zr]|répondant/i.test(e.html), `${type} : signature`)
  assert.ok(!/zoom|montant|€/i.test(e.html), `${type} : ni Zoom ni montant`)
  assert.ok(e.text.length > 50, `${type} : version texte`)
  if (dossier) writeFileSync(`${dossier}/${type}.html`, e.html)
}
assert.match(sujet(cas.confirmation), /^C’est confirmé : Parcours IA en 2 jours$/)
assert.ok(construireEmail(cas.confirmation).html.includes('En ligne'), 'en ligne affiché sans lien')
assert.ok(construireEmail(cas.rappel_j7).html.includes('liste des participants'), 'J-7 : liste des participants demandée')
assert.ok(!construireEmail(cas.rappel_j7, ).html.includes('undefined'))
assert.ok(!construireEmail(base('rappel_j7', { seances: [seance({ participants_remplis: true })] })).html.includes('liste des participants'), 'J-7 : rien si déjà remplie')
assert.ok(!construireEmail(cas.rappel_j2).html.includes('liste des participants'), 'J-2 : court')
assert.ok(construireEmail(cas.modification).html.includes('de 13h00 à 16h30'), 'modification : nouvel horaire')
assert.ok(construireEmail(cas.modification).html.includes('line-through'), 'modification : ancien barré')
assert.ok(construireEmail(base('confirmation', { destinataire: { nom: '<script>', email: 'x@exemple.be' } })).html.includes('&lt;script&gt;'), 'texte échappé')
// Salutation : prénom seulement s'il en a l'air, sinon « Bonjour, ».
for (const [nom, attendu] of [
  ['Claire Martin', 'Bonjour Claire,'],
  ['Jean-Pierre Martin', 'Bonjour Jean-Pierre,'],
  ['Élodie', 'Bonjour Élodie,'],
  ['Nom: Martin', 'Bonjour,'],
  ['Nom:', 'Bonjour,'],
  ['MARTIN Claire', 'Bonjour,'],
  ['LE-GRAND Claire', 'Bonjour,'],
  ['', 'Bonjour,'],
  [null, 'Bonjour,'],
]) {
  const destinataire = { nom, email: 'x@exemple.be' }
  const emails = {
    suivi: construireEmail(base('confirmation', { destinataire })),
    acces: construireAcces({ nom, lien: 'https://exemple.be/l', minutes: 15 }),
  }
  for (const [origine, e] of Object.entries(emails)) {
    assert.equal(e.text.split('\n')[0], attendu, `${origine} : ${nom}`)
    assert.ok(e.html.includes(`>${attendu}</p>`), `${origine} (HTML) : ${nom}`)
  }
}
// Habillage : le même dans les deux fonctions, logo avec texte de remplacement, fichiers présents dans le site.
assert.equal(entete('Titre <x>'), enteteAcces('Titre <x>'), 'en-tête identique dans les deux gabarits')
assert.equal(tete('Titre'), teteAcces('Titre'), 'balises de tête identiques')
assert.equal(signatureMarque(), signatureAcces(), 'pied identique')
assert.ok(entete('Titre <x>').includes('Titre &lt;x&gt;'), 'titre échappé')
const acces = construireAcces({ nom: 'Camille', lien: 'https://exemple.be/l', minutes: 15 })
if (dossier) writeFileSync(`${dossier}/connexion.html`, acces.html)
for (const { html } of [acces, ...Object.values(cas).map(construireEmail)]) {
  assert.match(html, /<img [^>]*alt="REVOLia"/, 'logo avec texte de remplacement')
  for (const [, fichier] of html.matchAll(/https:\/\/quiz\.revolia\.be(\/[\w./-]+)/g))
    assert.ok(existsSync(new URL(`../public${fichier}`, import.meta.url)), `fichier manquant : ${fichier}`)
}
// Rappels aux formateurs : tutoiement, sans bon de commande ni espace client, nombre inconnu jamais inventé.
for (const type of ['formateur_j7', 'formateur_j2']) {
  const e = construireEmail(base(type, { destinataire: { nom: 'Dominique Exemple', email: 'd@exemple.be' }, seances: [seance({ participants_prevus: null })] }))
  if (dossier) writeFileSync(`${dossier}/${type}.html`, e.html)
  for (const t of [e.html, e.text]) {
    assert.ok(t.includes('Bonjour Dominique,') && t.includes('Organisme Exemple') && t.includes('Rue de l') && t.includes('09h00'), `${type} : l’essentiel`)
    assert.ok(!/PO-2027|suivi\.revolia|15 participants|\b(vous|votre|vos)\b/i.test(t), `${type} : rien de l’email client`)
  }
  assert.match(e.sujet, /jeudi 14 janvier 2027/)
}
assert.ok(construireEmail(base('formateur_j2', { seances: [seance({ en_ligne: true, lieu: null })] })).html.includes('lien de connexion'), 'en ligne : que faire sans lien')

// Changement ou annulation après un rappel : le formateur voit ce qui a changé, au tutoiement.
const etat = (plus = {}) => ({ annulee: false, debut: '2027-01-14T08:00:00Z', fin: '2027-01-14T11:00:00Z', horaire_a_confirmer: false, lieu: 'Rue Ancienne 1', modalite: 'presentiel', ...plus })
const formateur = (type, details, plus = {}) => {
  const e = construireEmail(base(type, { destinataire: { nom: 'Dominique Exemple', email: 'd@exemple.be' }, details, seances: [seance({ debut: '2027-01-21T08:00:00Z', fin: '2027-01-21T11:00:00Z', ...plus })] }))
  if (dossier) writeFileSync(`${dossier}/${type}${details.avant.annulee ? '_maintenue' : ''}.html`, e.html)
  for (const t of [e.html, e.text]) assert.ok(!/PO-2027|suivi\.revolia|undefined|\b(vous|votre|vos)\b/i.test(t), `${type} : rien de l’email client`)
  return e
}
const deplacee = formateur('formateur_modification', { avant: etat(), apres: etat({ debut: '2027-01-21T08:00:00Z', fin: '2027-01-21T11:00:00Z' }) })
assert.match(deplacee.sujet, /^Changement : .*jeudi 21 janvier 2027/)
assert.match(deplacee.text, /Date et horaire : Jeudi 21 janvier 2027.*\(avant : Jeudi 14 janvier 2027/)
assert.ok(!deplacee.text.includes('Rue Ancienne'), 'lieu inchangé : pas annoncé comme un changement')
const annulee = formateur('formateur_annulation', { avant: etat(), apres: etat({ annulee: true }) })
assert.match(annulee.sujet, /^Annulée : .*jeudi 14 janvier 2027/)
assert.ok(annulee.text.includes('Rue Ancienne 1') && !annulee.text.includes('21 janvier'), 'annulée : la date et le lieu qu’il connaît')
// « annulée » en rouge sur étiquette blanche dans le titre : sur les deux emails d'annulation, et sur aucun autre.
for (const e of [annulee, construireEmail(cas.annulation)]) {
  assert.ok(/est <span style="background:#ffffff;color:#b3261e;[^"]*">annulée<\/span><\/p>/.test(e.html), 'annulation : mot en rouge')
}
const autres = Object.entries(cas).filter(([type]) => type !== 'annulation').map(([, d]) => construireEmail(d))
for (const e of [...autres, deplacee]) assert.ok(!e.html.includes('#b3261e'), 'pas de rouge ailleurs')
assert.match(formateur('formateur_modification', { avant: etat({ annulee: true }), apres: etat() }).sujet, /^Finalement maintenue : /)

console.log('✅ Emails du suivi : tous les tests passent.')

// Confirmation d'inscription (lien commun d'une formation).
{
  const e = construireInscription({ titre: 'IA <b>au</b> quotidien', organisme: 'Organisme Exemple', lien: 'https://suivi.exemple/inscription/confirmer#abc' })
  assert.ok(e.html.includes('Bonjour,') && e.html.includes('Confirmer mon inscription') && e.html.includes('#abc'), 'inscription : bouton')
  assert.ok(e.html.includes('IA &lt;b&gt;au&lt;/b&gt; quotidien') && !e.html.includes('<b>au'), 'inscription : titre échappé')
  assert.match(e.sujet, /^Confirmez votre inscription/)
  assert.ok(e.text.includes('#abc') && e.text.includes('24\u00a0heures'), 'inscription : version texte')
  if (dossier) writeFileSync(`${dossier}/inscription.html`, e.html)
}
console.log('Emails d’inscription : OK')
