// Tests des vues du suivi client (src/lib/suiviVues.ts) : dates belges, calendrier, agenda, tableur.
// Lancer : node --experimental-strip-types scripts/test-suivi-vues.mjs
import assert from 'node:assert/strict'
import * as V from '../src/lib/suiviVues.ts'

const seance = (x = {}) => ({
  id: 's-1', titre: 'Découvrir l’IA ; atelier, jour 1', sequence: null, statut: 'confirmee', debut: '2027-01-14T08:00:00Z', fin: '2027-01-14T15:30:00Z',
  horaire_a_confirmer: false, lieu: 'Rue de l’Exemple 2, 4000 Liège', en_ligne: false, participants_prevus: 12, numero_po: 'PO-1', ...x,
})

// Jour belge : 23 h 30 UTC en hiver, c'est déjà le lendemain à Bruxelles.
assert.equal(V.cleJour('2027-01-13T23:30:00Z'), '2027-01-14')
const m = Date.parse('2027-01-13T22:30:00Z') // 13 janvier, 23 h 30 en Belgique
assert.equal(V.delai('2027-01-13T22:45:00Z', m), 'Aujourd’hui')
assert.equal(V.delai('2027-01-14T08:00:00Z', m), 'Demain')
assert.equal(V.delai('2027-01-20T08:00:00Z', m), 'Dans 7 jours')
assert.equal(V.delai('2027-01-12T08:00:00Z', m), '')
assert.equal(V.joursAvant(null, m), null)
// Passage à l'heure d'été : un jour reste un jour.
assert.equal(V.joursAvant('2027-03-29T07:00:00Z', Date.parse('2027-03-27T08:00:00Z')), 2)

// Calendrier : semaines complètes, du lundi au dimanche.
const janvier = V.semainesDuMois('2027-01')
assert.equal(janvier[0][0], '2026-12-28')
assert.equal(janvier.at(-1)[6], '2027-01-31')
assert.ok(janvier.every((s) => s.length === 7))
assert.equal(V.semainesDuMois('2027-02').length, 4)
assert.equal(V.moisVoisin('2027-01', -1), '2026-12')
assert.equal(V.moisVoisin('2026-12', 1), '2027-01')
assert.equal(V.libelleMois('2027-08'), 'Août 2027')

assert.ok(V.correspond('Fédération des Artisans · L’IA', "artisans federation l'ia"))
assert.ok(!V.correspond('Fédération des Artisans', 'centre'))

// Agenda
const ics = V.construireIcs([seance(), seance({ id: 's-2', statut: 'annulee', horaire_a_confirmer: true, en_ligne: true, lieu: 'https://zoom.exemple/secret' }), seance({ id: 's-3', debut: null })], m, 'https://exemple.be')
assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2, 'une séance sans date n’est pas exportée')
assert.ok(ics.includes('UID:s-1@suivi.revolia.be\r\n'))
assert.ok(ics.includes('DTSTART:20270114T080000Z\r\nDTEND:20270114T153000Z'))
assert.ok(ics.includes('DTSTART;VALUE=DATE:20270114\r\nDTEND;VALUE=DATE:20270115'), 'horaire inconnu : journée entière')
assert.ok(ics.includes('SUMMARY:Découvrir l’IA \\; atelier\\, jour 1'))
assert.ok(ics.includes('STATUS:CANCELLED'))
assert.ok(!ics.includes('zoom'), 'jamais de lien de connexion')
assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75), 'lignes de 75 octets au plus')
assert.ok(!/[^\r]\n/.test(ics))

// Tableur
const csv = V.construireCsvSuivi([{ organisme: 'Organisme "Exemple"', seance: seance({ titre: '=1+1', participants_prevus: null }) }])
assert.ok(csv.startsWith('\ufeff"Date";"Horaire"'))
assert.ok(csv.includes('"14/01/2027";"09h00 – 16h30";"\'=1+1"'), 'formule neutralisée, heure belge')
assert.ok(csv.includes('"Organisme ""Exemple"""'))
assert.ok(csv.includes('"Jusqu’à 15"'))

// Statut : les mêmes mots dans la page, les fichiers et la console.
assert.equal(V.statutTexte(seance()), 'Confirmée')
assert.equal(V.statutTexte(seance({ lieu: null })), 'À confirmer (lieu manquant)')
assert.equal(V.statutTexte(seance({ lieu: 'À confirmer', horaire_a_confirmer: true })), 'À confirmer (horaire et lieu manquants)')
assert.equal(V.statutTexte(seance({ debut: null })), 'À confirmer (date manquante)')
assert.equal(V.statutTexte(seance({ lieu: null, en_ligne: true })), 'Confirmée')
assert.equal(V.statutTexte(seance({ lieu: 'https://zoom.exemple/secret' })), 'Confirmée')
assert.equal(V.statutTexte(seance({ statut: 'annulee', lieu: null })), 'Annulée')
assert.ok(V.construireCsvSuivi([{ organisme: 'X', seance: seance({ lieu: null }) }]).includes('"À confirmer (lieu manquant)"'))
const sansLieu = V.construireIcs([seance({ lieu: null })], m, 'https://exemple.be')
assert.ok(sansLieu.includes('STATUS:TENTATIVE') && sansLieu.includes('À confirmer (lieu manquant)'))
console.log('✅ Vues du suivi : tout est bon.')
