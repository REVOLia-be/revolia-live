// Tests des emails aux participants (supabase/functions/suivi-emails/{gabarit-participants,participants}.ts).
// Lancer : node --experimental-strip-types scripts/test-gabarit-participants.mjs [dossier-apercus]
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { construireEmailParticipant } from '../supabase/functions/suivi-emails/gabarit-participants.ts'
import { apercuGroupe, envoyerGroupe, lireRetour, signatureValable } from '../supabase/functions/suivi-emails/participants.ts'

const SITE = 'https://suivi.revolia.be'
const LIEN = 'https://us02web.zoom.us/j/1?pwd=a&x=1'
const seance = (x = {}) => ({
  id: 's1', titre: 'Découvrir l’IA', sequence: 'Parcours IA', debut: '2027-01-14T08:00:00Z', fin: '2027-01-14T11:30:00Z',
  horaire_a_confirmer: false, lieu: 'Rue de l’Exemple 2, 4000 Liège', en_ligne: false, lien: null, ...x,
})
const etat = (x = {}) => ({ annulee: false, debut: '2027-01-14T08:00:00Z', fin: '2027-01-14T11:30:00Z', horaire_a_confirmer: false, lieu: 'Rue de l’Exemple 2, 4000 Liège', modalite: 'presentiel', ...x })
const enLigne = seance({ en_ligne: true, lieu: null, lien: LIEN })
const base = (type, x = {}) => ({ type: `participant_${type}`, organisme: 'Organisme Exemple', prenom: 'Camille', seances: [seance()], ...x })
const cas = {
  inscription: base('inscription', { seances: [seance(), seance({ id: 's2', titre: 'Jour 2', debut: '2027-01-21T08:00:00Z', fin: '2027-01-21T11:30:00Z', en_ligne: true, lieu: null })] }),
  j7: base('j7'),
  j2: base('j2', { seances: [enLigne] }),
  modification: base('modification', { details: { avant: etat({ lieu: 'Ancienne salle' }), apres: etat() } }),
  lien: base('modification', { seances: [enLigne], details: { avant: etat({ lieu: null, modalite: 'en_ligne', lien: 'https://zoom.us/j/0' }), apres: etat({ lieu: null, modalite: 'en_ligne', lien: LIEN }) } }),
  maintenue: base('modification', { details: { avant: etat({ annulee: true }), apres: etat() } }),
  annulation: base('annulation', { details: { avant: etat({ lieu: 'Salle connue' }), apres: etat({ annulee: true }) } }),
}
const emails = Object.fromEntries(Object.entries(cas).map(([k, d]) => [k, construireEmailParticipant(d, SITE)]))
for (const [k, e] of Object.entries(emails)) {
  assert.ok(e.html.includes('Bonjour Camille,') && e.text.startsWith('Bonjour Camille,'), `${k} : salutation`)
  assert.ok(e.html.includes('REVOLia, pour Organisme Exemple') && e.html.includes('effacés 12 mois'), `${k} : signature et données`)
  assert.ok(!/montant|€|undefined|null|formateur|\(e\)/i.test(e.html + e.text + e.sujet), `${k} : rien d’inattendu`)
  if (process.argv[2]) writeFileSync(`${process.argv[2]}/participant_${k}.html`, e.html)
}
assert.equal(emails.inscription.sujet, 'Votre inscription est enregistrée : Parcours IA')
assert.ok(emails.inscription.html.includes('Le lien de connexion vous sera envoyé'), 'en ligne sans lien : on dit quand il arrive')
assert.ok(!emails.j7.html.includes('semaine') && emails.j7.html.includes('jeudi 14 janvier 2027'), 'J-7 : la date, pas « dans une semaine »')
assert.ok(emails.j2.html.includes('href="https://us02web.zoom.us/j/1?pwd=a&amp;x=1"') && emails.j2.text.includes(LIEN), 'J-2 : lien cliquable et en clair')
assert.ok(emails.modification.html.includes('Ancienne salle') && emails.modification.html.includes('line-through'), 'avant et maintenant')
assert.match(emails.lien.sujet, /^Nouveau lien de connexion/)
assert.ok(!emails.lien.html.includes('zoom.us/j/0'), 'l’ancien lien n’est pas répété')
assert.match(emails.maintenue.sujet, /^Finalement maintenue/)
assert.ok(emails.annulation.html.includes('Salle connue') && !emails.annulation.html.includes('Voir mes formations'), 'annulation : ce que la personne connaît')
const piege = construireEmailParticipant(base('j2', { prenom: '<b>x', organisme: '"<i>', seances: [seance({ titre: '<script>', en_ligne: true, lien: 'javascript:alert(1)' })] }), SITE)
assert.ok(!/<script>|<b>x|<i>|javascript:/.test(piege.html), 'texte échappé, lien douteux jamais posé')

// --- Envoi : un email par personne, ses séances seulement, reprise, limites ---
const personne = (n, x = {}) => ({ id: `p${n}`, prenom: `P${n}`, nom: 'Test', email: `p${n}@exemple.be`, seances: ['s1'], refait: null, ...x })
const groupe = (personnes, x = {}) => ({ type: 'participant_j2', organisme: 'Organisme Exemple', repondre_a: 'rita@exemple.be', seances: [enLigne, seance({ id: 's2', titre: 'Autre jour' })], destinataires: personnes, envois: [], ...x })
async function essai(g, reponses) {
  const envoyes = []
  const lots = []
  globalThis.fetch = async (_u, o) => {
    const corps = JSON.parse(o.body)
    envoyes.push({ ...corps, cle: o.headers['Idempotency-Key'] })
    return reponses(corps.to[0], envoyes.length)
  }
  await envoyerGroupe('e1', g, { cle: 'x', expediteur: 'REVOLia <x@exemple.be>', site: SITE }, async (r) => void lots.push(r))
  return { envoyes, lots, statuts: Object.fromEntries(lots.flat().map((r) => [r.id, r.statut])) }
}
const ok = () => new Response('{"id":"rs"}')
const refus = (code, name, message = '') => new Response(JSON.stringify({ name, message }), { status: code })
console.error = () => {}

const debut = Date.now()
let r = await essai(groupe(Array.from({ length: 7 }, (_, i) => personne(i))), ok)
assert.equal(r.envoyes.length, 7)
assert.ok(r.envoyes.every((e) => e.to.length === 1 && !e.bcc && !e.cc && e.reply_to === 'rita@exemple.be' && !e.html.includes('Autre jour')), 'chacun son email, sans les autres ni leurs séances')
assert.ok(!JSON.stringify(r.envoyes[0]).includes('p1@exemple.be'), 'aucune autre adresse visible')
assert.equal(new Set(r.envoyes.map((e) => e.cle)).size, 7, 'une clé par personne')
assert.deepEqual(r.lots.map((l) => l.length), [5, 2], 'noté lot par lot')
assert.ok(Date.now() - debut >= 690, 'rythme limité')
r = await essai(groupe([personne(1), personne(2), personne(3), personne(4)]), (a) => ({ 'p1@exemple.be': refus(422, 'validation_error', 'Invalid `to` field.'), 'p2@exemple.be': refus(409, 'invalid_idempotent_request'), 'p3@exemple.be': refus(500, 'x') })[a] ?? ok())
assert.deepEqual(r.statuts, { p1: 'non_distribue', p2: 'envoye', p3: 'echec', p4: 'envoye' })
r = await essai(groupe(Array.from({ length: 12 }, (_, i) => personne(i))), () => refus(429, 'daily_quota_exceeded'))
assert.ok(r.envoyes.length === 5 && Object.values(r.statuts).length === 12 && r.lots.flat().every((x) => x.statut === 'echec' && /limite/.test(x.erreur)), 'limite du jour : arrêt, tout le monde est noté')
r = await essai(groupe([personne(1)]), (_a, n) => (n === 1 ? refus(429, 'rate_limit_exceeded') : ok()))
assert.equal(r.statuts.p1, 'envoye', 'trop vite : un nouvel essai')
r = await essai(groupe([personne(1, { refait: 'rs-1' })]), ok)
assert.equal(r.envoyes[0].cle, 'suivi-e1-p1-rs-1', 'renvoi après un échec : nouvelle clé')

const a = apercuGroupe(groupe([personne(1), personne(2)], { envois: [{ nom: 'P1 Test', email: 'p1@exemple.be', statut: 'echec', erreur: 'x' }, { nom: 'P9 Test', email: 'p9@exemple.be', statut: 'envoye', erreur: null }] }), SITE)
assert.deepEqual(a.personnes.map((p) => [p.email, p.statut]), [['p9@exemple.be', 'envoye'], ['p1@exemple.be', null], ['p2@exemple.be', null]])

// --- Retours de Resend ---
const secret = `whsec_${Buffer.from('secret-de-test').toString('base64')}`
const brut = '{"type":"email.bounced","data":{"email_id":"rs1","bounce":{"type":"Permanent"}}}'
const quand = Math.floor(Date.now() / 1000)
const signer = (corps, t = quand) => `v1,${createHmac('sha256', 'secret-de-test').update(`m1.${t}.${corps}`).digest('base64')}`
const entetes = (s, t = quand) => new Headers({ 'svix-id': 'm1', 'svix-timestamp': String(t), 'svix-signature': s })
assert.equal(await signatureValable(entetes(`v1,AAAA ${signer(brut)}`), brut, secret), true)
assert.equal(await signatureValable(entetes(signer(brut)), brut + ' ', secret), false, 'corps modifié')
assert.equal(await signatureValable(entetes(signer(brut, quand - 600), quand - 600), brut, secret), false, 'trop ancien')
assert.equal(await signatureValable(entetes('v1,%%%'), brut, secret), false)
assert.equal(await signatureValable(new Headers(), brut, secret), false)
assert.equal(lireRetour(brut).perdue, true)
assert.equal(lireRetour(brut.replace('Permanent', 'Temporary')).perdue, false)
assert.equal(lireRetour('{"type":"email.delivered","data":{"email_id":"x"}}'), null)
assert.equal(lireRetour('pas du json'), null)
console.log('Emails aux participants : tests passés.')
