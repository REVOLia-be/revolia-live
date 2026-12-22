// Tests du planning lu par les agendas : supabase/functions/suivi-agenda/flux.ts et le relais Cloudflare.
// Lancer : node --experimental-strip-types scripts/test-suivi-agenda.mjs
import assert from 'node:assert/strict'
import { construireFlux } from '../supabase/functions/suivi-agenda/flux.ts'
import { onRequest } from '../functions/_middleware.js'

const s = (x = {}) => ({ id: 's-1', titre: 'Découvrir l’IA ; atelier, jour 1', annulee: false, debut: '2027-01-14T08:00:00Z', fin: '2027-01-14T15:30:00Z',
  horaire_a_confirmer: false, en_ligne: false, lieu: 'Rue de l’Exemple 2, 4000 Liège', modifie_le: '2026-12-22T10:00:00Z', ...x })
const deplie = (t) => t.replace(/\r\n /g, '')
const flux = construireFlux([s(), s({ id: 's-2', annulee: true, en_ligne: true, lieu: null }), s({ id: 's-3', debut: '2027-01-13T23:00:00Z', fin: null, horaire_a_confirmer: true, lieu: null })], 'https://exemple.be')
const [, un, deux, trois] = deplie(flux).split('BEGIN:VEVENT')

assert.ok(flux.startsWith('BEGIN:VCALENDAR\r\n') && flux.endsWith('END:VCALENDAR\r\n'))
assert.ok(flux.split('\r\n').every((l) => Buffer.byteLength(l) <= 75), 'lignes de 75 octets au plus')
assert.ok(!/[^\r]\n/.test(flux))
assert.ok(un.includes('UID:s-1@') && un.includes('DTSTART:20270114T080000Z\r\nDTEND:20270114T153000Z') && un.includes('TRANSP:OPAQUE'))
assert.ok(un.includes('SUMMARY:Découvrir l’IA \\; atelier\\, jour 1'))
assert.ok(deux.includes('SUMMARY:Annulée : ') && deux.includes('TRANSP:TRANSPARENT') && deux.includes('LOCATION:En ligne') && !deux.includes('CANCELLED'))
assert.ok(trois.includes('DTSTART;VALUE=DATE:20270114\r\nDTEND;VALUE=DATE:20270115') && trois.includes('Horaire à confirmer'), 'jour belge entier')
assert.equal(construireFlux([s()], 'x'), construireFlux([s()], 'x'), 'même planning, même fichier')
const plusTard = construireFlux([s({ modifie_le: '2026-12-22T11:00:00Z' })], 'x')
assert.ok(Number(plusTard.match(/SEQUENCE:(\d+)/)[1]) > Number(un.match(/SEQUENCE:(\d+)/)[1]))
assert.equal(construireFlux([], 'x').includes('VEVENT'), false, 'abonnement arrêté : planning vide mais valide')

// Agenda d'un formateur : l'organisme en plus, et la bonne page.
const pourFormateur = deplie(construireFlux([s({ formateur: true, organisme: 'Centre Exemple, Namur' })], 'https://exemple.be/planning'))
assert.ok(pourFormateur.includes('DESCRIPTION:Organisme : Centre Exemple\\, Namur\\nInformations à jour : https://exemple.be/planning'))
assert.ok(!un.includes('Organisme'))

// Relais : le jeton passe dans un en-tête, jamais dans l'adresse appelée.
const jeton = 'a1'.repeat(32)
const appels = []
globalThis.fetch = async (url, o) => (appels.push([String(url), o]), new Response('BEGIN:VCALENDAR'))
const lire = (chemin, method = 'GET') => onRequest({ request: new Request(`https://suivi.exemple.be${chemin}`, { method }), next: () => new Response('site') })
assert.equal(await (await lire(`/agenda/${jeton}.ics`)).text(), 'BEGIN:VCALENDAR')
assert.ok(!appels[0][0].includes(jeton) && appels[0][1].headers['x-agenda-jeton'] === jeton)
assert.equal((await lire('/agenda/essai.ics')).status, 404)
assert.equal((await lire(`/agenda/${jeton}.ics`, 'POST')).status, 404)
assert.equal(appels.length, 1)
assert.equal(await (await lire('/autre')).text(), 'site')
console.log('✅ Abonnement agenda : tout est bon.')
